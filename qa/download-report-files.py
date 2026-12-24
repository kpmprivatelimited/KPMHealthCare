"""Candidate backup downloader: password + enrolled TOTP, read-only Storage REST.
No credentials, tokens, paths, or error bodies are ever logged. Requires explicit allowlist RLS.
"""
import base64, hashlib, hmac, json, os, pathlib, re, struct, sys, time
import urllib.error, urllib.parse, urllib.request

PROD = "https://whkiqnytlecomiucyyeg.supabase.co"
LOCAL = "http://127.0.0.1:54321"
BUCKET = "kpm-medical-reports"
MAX_TOTAL = 30 * 1024 * 1024
UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
PATH = re.compile(rf"{UUID}/{UUID}/{UUID}\.pdf")
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError("Redirect refused")
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
def main():
    base = PROD
    if os.environ.get("KPM_BACKUP_LOCAL_TEST") == "1":
        if not (os.environ.get("GITHUB_ACTIONS") == "true" and
                os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted" and
                os.environ.get("GITHUB_REF") == "refs/heads/qa/synthetic-browser-rehearsal" and
                os.environ.get("GITHUB_REPOSITORY") == "kpmprivatelimited/KPMHealthCare"):
            raise ValueError("Local test context invalid")
        base = LOCAL
    cfg = json.loads(os.environ.pop("KPM_REPORT_READER_JSON"))
    if set(cfg) != {"email","password","factor_id","totp_secret","publishable_key"}:
        raise ValueError("Invalid credentials schema")
    if not re.fullmatch(UUID, cfg["factor_id"]): raise ValueError("Invalid factor ID")
    key = cfg["publishable_key"]
    # Production must use a publishable key, never a service-role or secret key.
    if base == PROD and not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", key):
        raise ValueError("Publishable key required")
    inventory = json.loads(pathlib.Path(sys.argv[1]).read_text())
    target = pathlib.Path(sys.argv[2]).resolve()
    if not isinstance(inventory,list) or not target.is_dir() or any(target.iterdir()):
        raise ValueError("Invalid or nonempty staging directory")
    paths = {}
    for item in inventory:
        if not isinstance(item,dict) or set(item)!={"name","size"}: raise ValueError("Invalid item")
        name=item["name"]
        if not isinstance(name,str) or not PATH.fullmatch(name) or name in paths:
            raise ValueError("Invalid or duplicate report path")
        if not re.fullmatch(r"[0-9]+",str(item["size"])): raise ValueError("Invalid report size")
        paths[name]=int(item["size"])
    if sum(paths.values()) > MAX_TOTAL: raise ValueError("Report bytes exceed transport cap")

    def call(path, token=None, data=None):
        headers={"apikey":key,"Accept":"application/json"}
        if token: headers["Authorization"]="Bearer "+token
        body=None
        if data is not None:
            headers["Content-Type"]="application/json"
            body=json.dumps(data).encode()
        req=urllib.request.Request(base+path,headers=headers,data=body)
        return opener.open(req,timeout=45)
    def auth_json(path,token=None,data=None):
        with call(path,token,data) as response:
            return json.loads(response.read(1024*1024))
    auth=auth_json("/auth/v1/token?grant_type=password",data={"email":cfg["email"],"password":cfg["password"]})
    token=auth["access_token"]
    factor="/auth/v1/factors/"+cfg["factor_id"]
    secret=cfg["totp_secret"].strip().replace(" ","").upper()
    raw=base64.b32decode(secret+"="*((-len(secret))%8),casefold=True)
    if len(raw)<16: raise ValueError("Invalid TOTP secret")
    if time.time()%30>26: time.sleep(5)
    challenge=auth_json(factor+"/challenge",token,{})
    digest=hmac.new(raw,struct.pack(">Q",int(time.time())//30),hashlib.sha1).digest()
    offset=digest[-1]&15
    code=str((int.from_bytes(digest[offset:offset+4],"big")&0x7fffffff)%1000000).zfill(6)
    verified=auth_json(factor+"/verify",token,{"challenge_id":challenge["id"],"code":code})
    token=verified["access_token"]
    # Token itself is verified by Supabase Storage. Reject lack of AAL2 locally as well.
    payload=token.split(".")[1]; claims=json.loads(base64.urlsafe_b64decode(payload+"="*((-len(payload))%4)))
    if claims.get("aal")!="aal2" or claims.get("role")!="authenticated": raise ValueError("AAL2 required")
    for name,size in paths.items():
        # Inventory is database-derived, but strict canonical names avoid traversal.
        dest=target.joinpath(*name.split("/"))
        dest.parent.mkdir(parents=True,exist_ok=True)
        url="/storage/v1/object/authenticated/"+BUCKET+"/"+urllib.parse.quote(name,safe="/")
        def read_once(out=None):
            h=hashlib.sha256(); n=0
            with call(url,token) as response:
                while chunk:=response.read(65536):
                    n+=len(chunk)
                    if n>size: raise ValueError("Object changed")
                    h.update(chunk)
                    if out: out.write(chunk)
            if n!=size: raise ValueError("Object size mismatch")
            return h.digest()
        with dest.open("xb") as out: first=read_once(out)
        if read_once()!=first: raise ValueError("Object hash changed")
    try:
        with call("/auth/v1/logout",token,{}) as response: response.read(4096)
    except Exception:
        # Session expiry still applies; do not print sensitive server output.
        pass
    print("PASS: read-only report inventory copied and independently hashed")
if __name__=="__main__":
    try: main()
    except Exception:
        print("Read-only report backup failed; diagnostic details suppressed",file=sys.stderr)
        sys.exit(1)
