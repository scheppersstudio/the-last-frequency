import subprocess, os
C='C:/Projects/the-last-frequency/pitch/clips/'; A='C:/Projects/the-last-frequency/public/assets/audio/'
T='C:/Users/sudasun/AppData/Local/Temp/claude/s/424479353311/scratchpad/tr/'; S=T+'seg/'; os.makedirs(S,exist_ok=True)
OUT='C:/Projects/the-last-frequency/pitch/clips/00-teaser.mp4'
ENC=['-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-r','30','-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-an']
BARS='scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,drawbox=y=0:w=iw:h=132:c=black:t=fill,drawbox=y=948:w=iw:h=132:c=black:t=fill'
def run(a): subprocess.run(['ffmpeg','-v','error','-y']+a,check=True)
# (kind, src, start, dur)
seq=[('card','line1',0,2.0),('g',0,0,0.1),
 ('clip','02-forest-radio',0.8,1.9),('clip','04-echo-fight',0.4,1.5),('clip','10-cold-open',1.5,1.3),('g',0,0,0.1),
 ('card','line2',0,1.8),
 ('clip','05-facility-door',0.8,1.0),('clip','11-hide-locker',3.3,1.0,1.45),('g',0,0,0.07),('clip','06-tunnel-wave',5.2,0.9),
 ('clip','12-grab-qte',1.25,1.2),('clip','07-boss',6.3,0.9),('g',0,0,0.1),('clip','14-ending-b',6.4,1.3),
 ('black',0,0,0.4),('title',0,0,3.9)]
files=[]; t=0; marks={}
for i,(k,src,st,d,*lift) in enumerate(seq):
    f=f'{S}{i:02d}.mp4'; files.append(f); marks.setdefault(k,[]).append(round(t,2))
    if k=='clip':
        vf=(f"crop=1066:600:107:36,scale=2016:1134,crop=1920:1080:x='48*t/{d}':y='27*t/{d}',"
            f"eq=contrast=1.1:saturation=0.88:gamma={1.04*(lift[0] if lift else 1)}:brightness=0.015,colorbalance=bs=0.06:rs=-0.02,vignette=PI/4.2,noise=alls=7:allf=t,{BARS},"
            f"fade=in:st=0:d=0.06,fade=out:st={d-0.06}:d=0.06")
        run(['-ss',str(st),'-t',str(d),'-i',C+src+'.mp4','-vf',vf]+ENC+[f])
    elif k=='g':
        run(['-f','lavfi','-i',f'color=c=0x101418:s=1920x1080:d={d}:r=30','-vf',f'noise=alls=90:allf=t+u,eq=contrast=1.6,hue=s=0.3,{BARS}']+ENC+[f])
    elif k=='black':
        run(['-f','lavfi','-i',f'color=c=black:s=1920x1080:d={d}:r=30']+ENC+[f])
    elif k=='card':
        run(['-f','lavfi','-i',f'color=c=0x05070a:s=1920x1080:d={d}:r=30','-loop','1','-t',str(d),'-i',f'{T}cards/{src}.png',
             '-filter_complex',f"[1]format=rgba,fade=in:st=0.15:d=0.45:alpha=1,fade=out:st={d-0.35}:d=0.3:alpha=1[t];[0][t]overlay,noise=alls=10:allf=t,vignette=PI/4,{BARS}"]+ENC+[f])
    elif k=='title':
        run(['-f','lavfi','-i',f'color=c=0x05070a:s=1920x1080:d={d}:r=30','-loop','1','-t',str(d),'-i',f'{T}cards/title.png','-loop','1','-t',str(d),'-i',f'{T}cards/foot.png',
             '-filter_complex',f"[1]format=rgba,fade=in:st=0:d=0.5:alpha=1[t];[2]format=rgba,fade=in:st=1.3:d=0.6:alpha=1[u];[0][t]overlay[a];[a][u]overlay,noise=alls=10:allf=t,vignette=PI/4,fade=out:st={d-0.5}:d=0.5"]+ENC+[f])
    t+=d
total=round(t,2); print('total',total, marks)
open(S+'list.txt','w').write(''.join(f"file '{f}'\n" for f in files))
run(['-f','concat','-safe','0','-i',S+'list.txt','-c','copy',S+'video.mp4'])
# audio: (file, at, volume, extra filter)
g=marks['g']; title=marks['title'][0]
au=[(A+'music/music_tension.mp3',0,0.55,f'afade=out:st={title-0.6}:d=0.6'),
    (A+'sfx/amb_tower_static.mp3',0,0.55,'atrim=0:2.2,afade=in:d=0.4,afade=out:st=1.8:d=0.4'),
    (A+'sfx/radio_squelch.mp3',1.95,0.8,''),
    (A+'vo/n_hook_mara_call.mp3',2.25,1.0,''),
    (A+'vo/n_hook_elias.mp3',7.0,1.0,''),
    (A+'sfx/music_sting_qte.mp3',marks['clip'][6]-0.05,0.9,''),
    (A+'sfx/endB_sting.mp3',g[-1],1.0,''),
    (A+'sfx/title_sting_2049.mp3',title,1.0,''),
    (A+'sfx/amb_radio_ghost.mp3',title+0.4,0.45,'atrim=0:3.2,afade=in:d=0.5,afade=out:st=2.6:d=0.6')]
for x in g[:-1]: au.append((A+'sfx/echo_hit_static.mp3',x,0.7,'atrim=0:0.5'))
for x in marks['clip'][3:6]: au.append((A+'sfx/cutscene_whoosh_1.mp3',x-0.15,0.5,''))
inp=[]; fc=[]
for j,(f,at,v,ex) in enumerate(au):
    inp+=['-i',f]; chain=(ex+',' if ex else '')+f'volume={v},adelay={int(at*1000)}:all=1'
    fc.append(f'[{j}]{chain}[a{j}]')
fc.append(''.join(f'[a{j}]' for j in range(len(au)))+f'amix=inputs={len(au)}:normalize=0,atrim=0:{total},alimiter=limit=0.89,loudnorm=I=-15:TP=-1.5[out]')
run(inp+['-filter_complex',';'.join(fc),'-map','[out]','-ar','48000','-c:a','aac','-b:a','192k',S+'audio.m4a'])
run(['-i',S+'video.mp4','-i',S+'audio.m4a','-c:v','libx264','-preset','slow','-crf','21','-maxrate','10M','-bufsize','20M','-pix_fmt','yuv420p','-color_range','tv','-c:a','copy','-shortest','-movflags','+faststart',OUT])
print('ok', os.path.getsize(OUT)//1024,'KB')
