"""Shared local video encoding and atomic receipt helpers."""
import json
import subprocess
from pathlib import Path


def encode_frames(frames, output, width, height, fps, *, intermediate=None):
    """Encode RGB images; optionally retain a lossless FFV1 intermediate."""
    command = ['ffmpeg', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{width}x{height}',
               '-r', str(fps), '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
               '-crf', '18', '-movflags', '+faststart', str(output)]
    if intermediate is not None:
        command += ['-an', '-c:v', 'ffv1', '-level', '3', '-pix_fmt', 'bgr0', str(intermediate)]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    try:
        for image in frames:
            process.stdin.write(image.convert('RGB').tobytes())
    finally:
        process.stdin.close()
    if process.wait() != 0:
        raise RuntimeError('FFmpeg failed')


def encode_project(concat, audio, output, fps):
    subprocess.run(['ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',str(concat),
                    '-i',str(audio),'-shortest','-r',str(fps),'-c:v','libx264','-threads','4',
                    '-preset','fast','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k',
                    '-movflags','+faststart',str(output)],check=True)


def write_receipt(path, receipt):
    """Publish complete JSON in one replace; never leave a partial receipt."""
    path = Path(path)
    temporary = path.with_name(path.name + '.tmp')
    try:
        temporary.write_text(json.dumps(receipt, indent=2) + '\n')
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
