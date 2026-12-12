import sys; sys.path.insert(0, '.')
from sources import *
c = Cerberus("yohananof"); print("yoh", c.latest("Stores"))
s = Shufersal(); print("shuf", s.links(5)[:1])
l = Laib("7290696200003"); f = l.files(); print("victory", len(f), [x for x in f if 'store' in x.get('fileType','').lower()][:2])
