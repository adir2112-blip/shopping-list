"""הורדת קבצי שקיפות מחירים מהרשתות (חוק המזון). כל פונקציה מחזירה bytes של XML."""
import urllib.request, urllib.parse, http.cookiejar, re, json, gzip, io, zipfile

UA = {"User-Agent": "Mozilla/5.0 (shopping-list price compare)"}

def _open(op, url, data=None, timeout=60):
    req = urllib.request.Request(url, data=data, headers=UA)
    return op.open(req, timeout=timeout)

def unpack(raw: bytes) -> bytes:
    if raw[:2] == b"\x1f\x8b":
        return gzip.decompress(raw)
    if raw[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(raw)); return z.read(z.namelist()[0])
    return raw

class Cerberus:
    """url.publishedprices.co.il (רמי לוי, יוחננוף ועוד)."""
    B = "https://url.publishedprices.co.il"
    def __init__(self, user):
        self.user = user
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        h = _open(self.op, self.B + "/login").read().decode()
        tok = re.search(r'name="csrftoken"[^>]*content="([^"]+)"', h).group(1)
        d = urllib.parse.urlencode({"username": user, "password": "", "csrftoken": tok, "Submit": "Sign in"}).encode()
        h = _open(self.op, self.B + "/login/user", d).read().decode()
        self.tok = re.search(r'name="csrftoken"[^>]*content="([^"]+)"', h).group(1)
    def list(self, search):
        d = urllib.parse.urlencode({"sSearch": search, "iDisplayLength": "100000", "csrftoken": self.tok, "cd": "/"}).encode()
        return [x["name"] for x in json.loads(_open(self.op, self.B + "/file/json/dir", d).read())["aaData"]]
    def get(self, name):
        return unpack(_open(self.op, f"{self.B}/file/d/{urllib.parse.quote(name)}", timeout=180).read())
    def latest(self, prefix):
        names = sorted(n for n in self.list(prefix) if n.startswith(prefix))
        return names[-1] if names else None

class Shufersal:
    B = "https://prices.shufersal.co.il"
    def __init__(self):
        self.op = urllib.request.build_opener()
    def links(self, cat, store=0):
        h = _open(self.op, f"{self.B}/FileObject/UpdateCategory?catID={cat}&storeId={store}").read().decode()
        return re.findall(r'href="(https://[^"]+\.gz[^"]*)"', h.replace("&amp;", "&"))
    def get(self, url):
        return unpack(_open(self.op, url, timeout=180).read())

class Laib:
    """laibcatalog.co.il (ויקטורי)."""
    B = "https://laibcatalog.co.il"
    def __init__(self, edi):
        self.edi = edi; self.op = urllib.request.build_opener()
    def files(self, branch=None):
        q = {"edi": self.edi}
        if branch is not None: q["branchNumber"] = branch
        return json.loads(_open(self.op, f"{self.B}/webapi/api/getfiles?" + urllib.parse.urlencode(q), timeout=90).read())
    def get(self, file_name):
        return unpack(_open(self.op, f"{self.B}/webapi/{self.edi}/{urllib.parse.quote(file_name)}", timeout=180).read())
