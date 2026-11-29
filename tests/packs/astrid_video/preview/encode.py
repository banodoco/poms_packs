"""Shared local video encoding and atomic receipt helpers."""
import json
import os
import subprocess
import tempfile
from pathlib import Path


def _encode(command, frames=None):
    """Run either raw-frame or file-backed FFmpeg input with one cleanup path."""
    process=subprocess.Popen(command,stdin=subprocess.PIPE if frames is not None else None)
    try:
        if frames is not None:
            for image in frames:
                process.stdin.write(image.convert('RGB').tobytes())
            process.stdin.close()
        status=process.wait()
    except BaseException:
        if process.stdin is not None:
            try:process.stdin.close()
            except OSError:pass
        if process.poll() is None:process.kill()
        process.wait()
        raise
    if status!=0:raise RuntimeError('FFmpeg failed')


def encode_frames(frames, output, width, height, fps, *, intermediate=None):
    """Encode RGB images; optionally retain a lossless FFV1 intermediate."""
    command=['ffmpeg','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{width}x{height}',
             '-r',str(fps),'-i','-','-an','-c:v','libx264','-pix_fmt',
             'yuv420p' if width%2==0 and height%2==0 else 'yuv444p',
             '-crf','18','-movflags','+faststart',str(output)]
    if intermediate is not None:command+=['-an','-c:v','ffv1','-level','3','-pix_fmt','bgr0',str(intermediate)]
    _encode(command,frames)


def encode_project(concat, audio, output, fps, width, height):
    _encode(['ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',str(concat),
             '-i',str(audio),'-shortest','-r',str(fps),'-c:v','libx264','-threads','4',
             '-preset','fast','-crf','19','-pix_fmt','yuv420p' if width%2==0 and height%2==0 else 'yuv444p','-c:a','aac','-b:a','128k',
             '-movflags','+faststart',str(output)])


def write_receipt(path, receipt):
    """Publish complete JSON in one replace; never leave a partial receipt."""
    path = Path(path)
    fd,temporary=tempfile.mkstemp(prefix='.'+path.name+'.',suffix='.tmp',dir=path.parent)
    try:
        with os.fdopen(fd,'w') as output:
            json.dump(receipt,output,indent=2)
            output.write('\n')
        os.replace(temporary,path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def resolve_font_path(css_families):
    """Honor the authored CSS family order using available fontconfig fonts."""
    families=[family.strip().strip('\"\'') for family in css_families.split(',')]
    installed=subprocess.check_output(['fc-list',':','family'],text=True)
    known={name.strip().casefold() for line in installed.splitlines() for name in line.split(',')}
    for family in families:
        if family.casefold() in known or family.casefold() in {'serif','sans-serif','monospace'}:
            path=subprocess.check_output(['fc-match','-f','%{file}',family],text=True).strip()
            if path and Path(path).is_file():return path
    raise ValueError(f'No available configured font in {css_families}')
