import sys,glob
from PIL import Image,ImageDraw
d,out=sys.argv[1],sys.argv[2]; fs=sorted(glob.glob(d+'/*.png')) if len(sys.argv)<4 else [d+'/'+x+'.png' for x in sys.argv[3].split(',')]
ims=[]
for f in fs:
    im=Image.open(f).convert('RGB').resize((640,400)); ImageDraw.Draw(im).text((6,6),f.split('/')[-1],fill=(255,0,255)); ims.append(im)
W=Image.new('RGB',(1280,400*((len(ims)+1)//2)))
for i,im in enumerate(ims): W.paste(im,((i%2)*640,(i//2)*400))
W.save(out)
