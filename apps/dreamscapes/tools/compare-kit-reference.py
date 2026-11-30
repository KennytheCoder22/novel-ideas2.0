"""Local review only: the user's recording never enters public runtime assets."""
import argparse, io, json, subprocess
from pathlib import Path
import cv2
from PIL import Image, ImageDraw

parser=argparse.ArgumentParser()
parser.add_argument('reference',type=Path)
parser.add_argument('--ffmpeg',default='C:/Users/KenBR/AppData/Local/ms-playwright/ffmpeg-1011/ffmpeg-win64.exe')
args=parser.parse_args()
out=Path(__file__).resolve().parents[1]/'verification/kit-performance'
reference=cv2.VideoCapture(str(args.reference))
kit=cv2.VideoCapture(str(out/'side-normal-speed.webm'))
fps=24
positions={}
def frame(capture,t):
    key=id(capture);index,pixels=positions.get(key,(-1,None))
    requested=round(t*capture.get(cv2.CAP_PROP_FPS))
    if requested<index:
        capture.set(cv2.CAP_PROP_POS_FRAMES,0);index=-1
    while index<requested:
        ok,next_pixels=capture.read()
        if not ok:break
        pixels=next_pixels;index+=1
    if pixels is None:raise RuntimeError(f'Cannot read frame at {t}')
    positions[key]=(index,pixels)
    return Image.fromarray(cv2.cvtColor(pixels,cv2.COLOR_BGR2RGB))
def comparison(t):
    canvas=Image.new('RGB',(1280,410),'#19191d')
    for x,capture,time in [(0,reference,min(t,11.15)),(640,kit,min(t,13.9))]:
        im=frame(capture,time);im.thumbnail((640,360));canvas.paste(im,(x+(640-im.width)//2,45))
    d=ImageDraw.Draw(canvas)
    d.text((15,12),'Your reference recording',fill='white')
    d.text((655,12),'Kit - unobstructed side view',fill='white')
    d.text((1160,12),f'{t:04.1f} s',fill='white')
    return canvas
command=[args.ffmpeg,'-hide_banner','-loglevel','error','-f','image2pipe','-c:v','mjpeg','-framerate',str(fps),'-i','pipe:0','-c:v','libvpx','-deadline','realtime','-cpu-used','8','-b:v','2500k','-pix_fmt','yuv420p','-y',str(out/'reference-comparison.webm')]
encoder=subprocess.Popen(command,stdin=subprocess.PIPE,stderr=subprocess.PIPE)
try:
    for i in range(14*fps):
        buf=io.BytesIO();comparison(i/fps).save(buf,format='JPEG',quality=90);encoder.stdin.write(buf.getvalue())
    encoder.stdin.close();error=encoder.stderr.read();code=encoder.wait()
    if code:raise RuntimeError(error.decode())
finally:
    if encoder.poll() is None:encoder.kill()
times=[0,5.8,6.7,7.45,7.85,8.3,8.9,9.55,10.65,11.2]
sheet=Image.new('RGB',(1280,len(times)*226),'white')
for i,t in enumerate(times):
    im=comparison(t);im.thumbnail((1280,220));sheet.paste(im,((1280-im.width)//2,i*226))
sheet.save(out/'reference-comparison.jpg',quality=92)
(out/'reference-comparison.json').write_text(json.dumps({'reference':str(args.reference),'fps':fps,'seconds':14,'referenceEndHeldAfter':11.15,'kitTiming':'Unmodified authored seconds; no time warping or speed adjustment.'},indent=2))
print(out/'reference-comparison.webm')
