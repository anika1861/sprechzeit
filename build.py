# Собирает приложение из src/ в docs/. Нужно один раз: npm install
import re,os,shutil,hashlib,json,glob,subprocess
R=os.path.dirname(os.path.abspath(__file__))+'/'; src=open(R+'src/index.html').read()
D=R+'docs/'; shutil.rmtree(D,ignore_errors=True); os.makedirs(D+'fonts'); shutil.copytree(R+'src/audio',D+'audio'); shutil.copytree(R+'src/icons',D+'icons')
# шрифты рядом с приложением
css=''
for pk,fam,ws in (('fira-sans','Fira Sans',(400,500,600)),('fira-sans-extra-condensed','Fira Sans Extra Condensed',(500,600,700))):
    for w in ws:
        for sub,rng in (('cyrillic','U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'),('latin','U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD')):
            f=f'{pk}-{sub}-{w}-normal.woff2'; shutil.copy(R+f'node_modules/@fontsource/{pk}/files/{f}',D+'fonts/'+f)
            css+=f'@font-face{{font-family:"{fam}";font-weight:{w};font-display:swap;src:url(fonts/{f}) format("woff2");unicode-range:{rng}}}\n'
open(D+'fonts.css','w').write(css)
m=re.search(r'<script>\n(\{\n/\* -+ содержание недели.*?)</script>\n</body>',src,re.S); assert m
open(D+'app.js','w').write(m.group(1)); shutil.copy(R+'src/standalone.js',D); shutil.copy(R+'node_modules/qrcode-generator/'+('qrcode.js' if os.path.exists(R+'node_modules/qrcode-generator/qrcode.js') else 'dist/qrcode.js'),D+'qrcode.js')
h=src.replace(m.group(0),'<script src="qrcode.js"></script>\n<script src="standalone.js"></script>\n<script src="app.js"></script>\n</body>')
h=re.sub(r'<link rel="stylesheet" href="https://fonts[^>]+>','<link rel="stylesheet" href="fonts.css">',h)
h=re.sub(r'<meta name="claude:search"[^>]+>\n?','',h); h=re.sub(r'<title>.*?</title>','<title>Sprechzeit</title>',h)
h=h.replace('<meta charset="utf-8">','''<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self'; manifest-src 'self'; worker-src 'self'; connect-src 'self' https://api.anthropic.com https://api.github.com; base-uri 'none'; form-action 'none'">
<meta name="description" content="Тренажёр разговорного немецкого: диалоги с ИИ, разбор ошибок, карточки.">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#ffd45c">
<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icons/icon-192.png"><link rel="apple-touch-icon" href="icons/icon-192.png">''')
assert '<script>' not in h
open(D+'index.html','w').write(h)
json.dump({"name":"Sprechzeit","short_name":"Sprechzeit","description":"Тренажёр разговорного немецкого","lang":"ru","id":"./","start_url":"./","scope":"./","display":"standalone","background_color":"#ffd45c","theme_color":"#ffd45c","icons":[{"src":"icons/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icons/icon-512.png","sizes":"512x512","type":"image/png"},{"src":"icons/maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]},open(D+'manifest.webmanifest','w'),ensure_ascii=False,indent=1)
files=sorted(os.path.relpath(f,D) for f in glob.glob(D+'**/*',recursive=True) if os.path.isfile(f))
v=hashlib.sha256(b''.join(open(D+f,'rb').read() for f in files)).hexdigest()[:10]
shell=['./']+[f for f in files if f!='index.html']
open(D+'sw.js','w').write(open(R+'src/sw.js').read().replace('__V__',v).replace('__SHELL__',json.dumps(shell)))
open(D+'.nojekyll','w').close()
print(v,len(files),'files',sum(os.path.getsize(D+f) for f in files)//1024,'KB')
