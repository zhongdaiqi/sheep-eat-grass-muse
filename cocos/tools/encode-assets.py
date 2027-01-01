# 二进制素材转 base64 文本入库（GitHub 连接器只能推 UTF-8），CI 构建前由 decode-assets.ps1 还原。
import base64, os
ROOT=os.path.join(os.path.dirname(__file__),'..')
SRC=os.path.join(ROOT,'assets','resources')
DST=os.path.join(ROOT,'assets-base64')
for dirpath,_,files in os.walk(SRC):
    for f in files:
        if f.endswith('.meta'): continue
        p=os.path.join(dirpath,f)
        rel=os.path.relpath(p,SRC)
        out=os.path.join(DST,rel+'.b64')
        os.makedirs(os.path.dirname(out),exist_ok=True)
        with open(p,'rb') as fh: data=base64.b64encode(fh.read()).decode()
        with open(out,'w') as fh:
            for i in range(0,len(data),100): fh.write(data[i:i+100]+'\n')
        print(rel, os.path.getsize(p), '->', os.path.getsize(out))
