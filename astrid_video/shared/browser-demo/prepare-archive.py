#!/usr/bin/env python3
"""Stage an exported Astrid timeline and its embedded video for the local demo host."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import re
from zipfile import BadZipFile, ZipFile


DEMO_ID = 'timeline-archive'
VIDEO_EXTENSIONS = {'video/mp4': 'mp4', 'video/webm': 'webm'}
MAX_JSON_BYTES = 64 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_json(archive, entry):
    require(archive.getinfo(entry).file_size <= MAX_JSON_BYTES, f'{entry} is too large')
    value = json.loads(archive.read(entry))
    require(isinstance(value, dict), f'{entry} must contain a JSON object')
    return value


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def frame(seconds, fps):
    return math.floor(seconds * fps + 0.5)


def timeline_window(clips, visual_tracks, asset_id, fps, start, seconds):
    intervals = []
    for clip in clips:
        clip_type = clip.get('clipType') or ('hold' if number(clip.get('hold')) else 'media')
        require(clip.get('track') in visual_tracks and clip.get('asset') == asset_id
                and clip_type == 'media' and not clip.get('text'),
                'only visual media clips from one embedded video are supported')
        require(not any(clip.get(key) for key in (
            'effects', 'entrance', 'exit', 'continuous', 'transition', 'elementRef', 'keyframes',
        )), 'clip effects, transitions, elements, and keyframes are not supported')
        require(clip.get('enabled', True) and clip.get('active', True) and not any(
            clip.get(key) for key in ('disabled', 'hidden', 'deleted')
        ), 'only active visual clips are supported')
        at, speed = clip['at'], clip.get('speed', 1)
        source_start, source_end = clip.get('from'), clip.get('to')
        require(number(at) and at >= 0 and number(speed) and speed > 0
                and number(source_start) and number(source_end) and 0 <= source_start < source_end,
                'media clips must have explicit, valid source trims')
        # Match the App's timeline-duration and frame-grid rules, including legacy holds.
        duration = clip.get('hold', source_end - source_start)
        require(number(duration) and duration > 0, 'media clips must have positive durations')
        clip_first = frame(at, fps)
        intervals.append((clip_first, clip_first + max(1, frame(duration / speed, fps))))

    first = frame(start, fps)
    timeline_end = max(end for _, end in intervals)
    count = min(frame(6, fps), timeline_end - first) if seconds is None else frame(seconds, fps)
    end = first + count
    require(count > 0 and end <= timeline_end, 'requested window is outside the timeline frame range')
    cursor = first
    segment_frames = []
    for clip_first, clip_end in sorted(intervals):
        if clip_end <= first or clip_first >= end:
            continue
        require(max(first, clip_first) == cursor, 'requested window contains a gap or overlapping clips')
        segment_end = min(end, clip_end)
        segment_frames.append(segment_end - cursor)
        cursor = segment_end
    require(cursor == end, 'requested window contains a gap')
    return first, end, segment_frames


def prepare_archive(source, destination, start, seconds):
    with ZipFile(source) as archive:
        names = archive.namelist()
        require(len(names) == len(set(names)), 'archive contains duplicate entries')
        manifest = read_json(archive, 'manifest.json')
        timeline = read_json(archive, 'timeline.json')
        require(manifest.get('format') == 'astrid.timeline/1' and timeline.get('schema_version') == 1,
                'expected an astrid.timeline/1 archive')
        require(not any(manifest.get(key) for key in ('elements', 'transcripts', 'theme'))
                and not timeline.get('shots') and not timeline.get('placements'),
                'shots, placements, elements, transcripts, and custom themes are not supported')

        parent = timeline['parent']
        config = parent['config']
        clips = config['clips']
        require(clips and parent.get('clips', clips) == clips, 'archive needs a consistent, nonempty parent timeline')
        require(not config.get('effects') and not config.get('theme') and not config.get('pinnedShotGroups')
                and not config['output'].get('background'),
                'timeline effects, groups, themes, and background media are not supported')
        fps = config['output']['fps']
        require(type(fps) is int and fps > 0, 'timeline frame rate must be a positive integer')
        visual_tracks = {track['id'] for track in config['tracks'] if track['kind'] == 'visual'}
        assets = parent['registry']['assets']
        require(len(assets) == 1, 'archive must have exactly one registered video asset')
        asset_id, asset = next(iter(assets.items()))
        media_id = asset['media_id']
        match = re.fullmatch(r'sha256:([a-f0-9]{64})', media_id)
        require(match, 'registered asset needs a SHA-256 media ID')
        digest = match[1]
        media = manifest['media']
        require(len(media) == 1 and media[0].get('sha256') == digest,
                'manifest must contain the registered embedded video')
        media = media[0]
        extension = VIDEO_EXTENSIONS.get(media['media_type'])
        require(extension, 'embedded video must be MP4 or WebM')
        media_entry = f'media/{digest}'
        require(set(names) == {'manifest.json', 'timeline.json', media_entry},
                'archive has a missing video entry or unsupported extra entries')
        member = archive.getinfo(media_entry)
        size = media['size']
        require(type(size) is int and 0 < size == member.file_size, 'embedded video size does not match manifest')
        first, end, segment_frames = timeline_window(clips, visual_tracks, asset_id, fps, start, seconds)

        filename = f'{digest}.{extension}'
        metadata = {key: asset[key] for key in ('duration', 'resolution', 'fps') if key in asset}
        metadata.update(file=f'./demos/{DEMO_ID}/media/{filename}', type=media['media_type'],
                        filename=media.get('original_name') or filename, content_sha256=digest)
        name = manifest['name']
        timeline_name = parent['name']
        require(all(isinstance(value, str) and value.strip() for value in (
            name, timeline_name, timeline['project_id'], timeline['timeline_id'], asset_id,
        )), 'archive is missing its project, timeline, or asset identity')
        definition = {
            'id': DEMO_ID, 'title': name, 'fps': fps, 'canvas': {'width': 1600, 'height': 900},
            'workspace': {
                'id': timeline['project_id'], 'projectName': name,
                'timelineId': timeline['timeline_id'], 'timelineName': timeline_name,
                'seed': {'config': config, 'registry': {'assets': {asset_id: metadata}}},
            },
            'source': {'id': asset_id, 'binding': media_id, 'fps': fps, 'first': first, 'last': end - 1, 'rate': 1},
            'panels': {'inspector': 'host:properties'},
            'views': {'standard': {'layout': 'dock', 'panel': 'inspector', 'lanes': [],
                                   'preview': 'standard', 'focus': 'none'}},
            'beats': [
                {'id': f'playback-{index}', 'view': 'standard', 'frames': length, 'move': 0,
                 'section': 'ASTRID · LOCAL PROJECT', 'title': timeline_name, 'detail': ''}
                for index, length in enumerate(segment_frames, start=1)
            ],
        }
        module = f'export default JSON.parse({json.dumps(json.dumps(definition, allow_nan=False))});\n'
        destination.mkdir(parents=True, exist_ok=True)
        require(not any(destination.iterdir()), 'staging destination must be empty')
        media_folder = destination / 'media'
        media_folder.mkdir()
        media_file = media_folder / filename
        definition_file = destination / 'definition.ts'
        verified_digest = hashlib.sha256()
        copied = 0
        try:
            with archive.open(member) as entry, media_file.open('xb') as video:
                while chunk := entry.read(1024 * 1024):
                    copied += len(chunk)
                    require(copied <= size, 'embedded video exceeds its manifest size')
                    verified_digest.update(chunk)
                    video.write(chunk)
            require(copied == size and verified_digest.hexdigest() == digest,
                    'embedded video integrity check failed')
            definition_file.write_text(module, encoding='utf-8')
        except (OSError, ValueError, BadZipFile, RuntimeError):
            definition_file.unlink(missing_ok=True)
            media_file.unlink(missing_ok=True)
            media_folder.rmdir()
            raise
    print(f'Prepared {end - first} timeline frames at {fps} fps (starting at {first / fps:g}s).')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path, help='exported .astrid file')
    parser.add_argument('dest', type=Path, help='empty staging directory for demos/timeline-archive')
    parser.add_argument('--start', type=float, default=0, help='start on the timeline, in seconds (default: 0)')
    parser.add_argument('--seconds', type=float, help='window in seconds (default: up to 6)')
    args = parser.parse_args()
    if not number(args.start) or args.start < 0:
        parser.error('--start must be a finite nonnegative number')
    if args.seconds is not None and (not number(args.seconds) or args.seconds <= 0):
        parser.error('--seconds must be a finite positive number')
    try:
        prepare_archive(args.archive, args.dest, args.start, args.seconds)
    except (OSError, ValueError, BadZipFile, RuntimeError, TypeError, KeyError, AttributeError, OverflowError) as error:
        parser.exit(1, f'Cannot prepare Astrid archive: {error}\n')


if __name__ == '__main__':
    main()
