"""Check the Git index before publication. Do not rely on local ignore rules."""
from pathlib import Path
import hashlib, json, re, subprocess, sys

def digest(b):
    return hashlib.sha256(b).hexdigest()

def normalized(b):
    return digest(re.sub(rb"\s+", b"", b))

def denied(b, path, forbidden):
    key = re.sub(rb"[^a-z0-9]", b"", path.lower())
    vendors = rb"(?i)(?:\breui\b|@reui|react[\s._/-]*bits|pika[\s._-]*icons|(?:keenthemes|reui)\.io)"
    if any(v in key for v in (b"reactbits", b"reui", b"pikaicons", b"uiregistry")):
        return True
    if path.startswith((b"src/", b"content/", b"app/", b"site/", b"shared/", b"docs/hosted/", b"docs/components/ui/")):
        return True
    if forbidden.intersection((digest(b), digest(b.replace(b"\r\n",b"\n")), normalized(b))):
        return True
    if path in (b"scripts/check-public.py", b".oxlintrc.json"):
        return False  # these files contain the prohibited names as patterns
    if re.search(vendors, b):
        return True
    return (b"\x00" in b and path not in (b".github/assets/inventory.gif", b".github/assets/inventory.png"))

def main():
    policy = Path(".github/reviewed.json")
    forbidden = set(Path(".github/blocked.sha256").read_text().splitlines())
    if len(forbidden) < 200 or not all(re.fullmatch("[0-9a-f]{64}", h) for h in forbidden):
        raise SystemExit("Incomplete registry fingerprints")
    rows = subprocess.check_output(["git","ls-files","--stage","-z"]).split(b"\0")
    files = {}
    compiled = {}
    for line in filter(None,rows):
        header,path = line.split(b"\t",1)
        mode,oid,stage = header.split()
        if mode not in (b"100644",b"100755") or stage != b"0":
            raise SystemExit("Unexpected link or index conflict")
        data = subprocess.check_output(["git","cat-file","blob",oid])
        if path.startswith(b"frontend/") and path != b"frontend/README.md":
            if forbidden.intersection((digest(data), normalized(data))):
                raise SystemExit("Restricted fingerprint in compiled output")
            compiled[path.decode()[9:]] = data
            continue
        if denied(data,path,forbidden):
            raise SystemExit("Restricted source or asset: "+repr(path))
        if path != bytes(policy):
            files[path.decode()] = digest(data)
    if compiled:
        import runpy
        runpy.run_path("scripts/check-console.py")["check"](compiled)
    if sys.argv[1:]==["--record-review"]:
        policy.write_text(json.dumps(files,indent=2,sort_keys=True)+"\n")
    elif files != json.loads(policy.read_text()):
        raise SystemExit("Files differ from the reviewed set. Check provenance and update the review manifest.")
    print("Paid UI check passed for",len(files),"reviewed files and",len(forbidden),"blocked fingerprints")

if __name__=="__main__":
    main()
