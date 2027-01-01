import re
data=open(r'C:\Program Files (x86)\CocosDashboard\resources\cocos.asar','rb').read()
for pat in [rb'/api/[A-Za-z0-9/_-]+', rb'[A-Za-z0-9/_-]*download[A-Za-z0-9/_-]*']:
    hits=sorted(set(m.decode(errors='ignore') for m in re.findall(pat,data)))
    print('pattern',pat,'count',len(hits))
    for h in hits[:300]: print(h[:200])
