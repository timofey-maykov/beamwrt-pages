"""Only change the apex between two known address sets. Stop on operator changes."""
import os, ssl, time, socket, hashlib, json,  subprocess, urllib.request, re
host="beamwrt.cc"
vps="vps.beamwrt.cc"
pages="timofey-maykov.github.io"
def api(path, body=None):
    zone=os.environ["ZONE"]
    assert re.fullmatch("[a-f0-9]{32}",zone)
    req=urllib.request.Request("https://api.cloudflare.com/client/v4/zones/"+zone+"/dns_records"+path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization":"Bearer "+os.environ["KEY"],"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=12) as res:
        data=json.load(res)
    if not data["success"]: raise ValueError("DNS operation failed")
    return data["result"]
def records():
    items=api("?name="+host+"&type=CNAME&per_page=100")
    if len(items)!=1: raise ValueError("Unexpected DNS record count")
    r=items[0]
    if r["name"]!=host or r["type"]!="CNAME" or r["proxied"] or r["content"] not in (pages,vps):
        raise ValueError("Unexpected DNS, no changes")
    return r
def change(rr,goal):
    assert goal in [vps,pages]
    if rr["content"]==goal and rr["ttl"]==60: return
    if records()!=rr: raise RuntimeError("DNS changed during check")
    api("/batch",{"patches":[{"id":rr["id"],"content":goal,"ttl":60}]})
    time.sleep(4)
    after=records()
    assert after["content"]==goal and after["ttl"]==60
    print("Updated apex to",goal,"TTL 60")
def read(ip,path):
    return subprocess.check_output(["curl","-q","--noproxy","*","--resolve",host+":443:"+ip,
        "-fsS","--max-time","6","--compressed","https://"+host+"/"+path],timeout=8)
def healthy(ip):
    try:
        with socket.create_connection((ip,443),timeout=5) as sock:
            with ssl.create_default_context().wrap_socket(sock,server_hostname=host) as tls:
                days=int((ssl.cert_time_to_seconds(tls.getpeercert()['notAfter'])-time.time())/86400)
                print(ip,"TLS days",days,flush=True)
        html=read(ip,"")
        assert b"Beam WRT" in html and json.loads(read(ip,"stable.json"))["rc06"]
        for path in ["ui/app.js","ui/app.css"]:
            h=hashlib.sha256(read(ip,path)).hexdigest()[:16]
            assert (path+"?v="+h).encode() in html
        return days
    except Exception as e:
        print(ip,"failed",type(e).__name__,flush=True)
        return -1
def main(mode):
    assert mode in ("inspect","prepare","pages","auto")
    rr=records()
    primary=rr["content"]==vps
    print("Current", "VPS" if primary else "Pages", "mode",mode,flush=True)
    if mode=="prepare":
        change(rr,rr["content"])
        return
    assert socket.gethostbyname(vps)=="89.127.197.49"
    backup=healthy("185.199.108.153")
    if backup<0: backup=healthy("185.199.110.153")
    live=healthy("89.127.197.49")
    if mode=="pages":
        if backup<0: raise RuntimeError("Reserve unavailable")
        change(rr,pages)
        return
    if mode=="auto":
        if primary and live<0:
            for _ in range(2):
                time.sleep(12)
                live=healthy("89.127.197.49")
                if live>=0: break
            if live<0 and backup>=0: change(rr,pages)
        elif not primary and live>=1:
            for _ in range(2):
                time.sleep(15)
                live=healthy("89.127.197.49")
                if live<1: break
            if live>=1: change(rr,vps)
    if backup<21 or live<14:
        raise RuntimeError("Check origin availability and TLS renewal")
    print("Both origins healthy")
if __name__=="__main__": main(os.environ["MODE"])
