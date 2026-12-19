#!/bin/bash
# rebuild + copy dist to /tmp/qadist with console hook, serve on 4180
cd "$(dirname "$0")/../../.." && npx vite build >/tmp/build.log 2>&1 || { tail -20 /tmp/build.log; exit 1; }
rm -rf /tmp/qadist && cp -r dist /tmp/qadist
HOOK='<script>window.__logs=[];(function(){for(const k of ["log","info","warn","error"]){const o=console[k];console[k]=function(...a){try{window.__logs.push(k+": "+a.map(x=>{try{return typeof x==="string"?x:(x&&x.stack)||JSON.stringify(x)}catch(e){return String(x)}}).join(" ").slice(0,400))}catch(e){};o.apply(console,a)}}window.addEventListener("error",e=>window.__logs.push("ERR: "+e.message+" "+(e.filename||"")+":"+(e.lineno||"")));window.addEventListener("unhandledrejection",e=>window.__logs.push("REJ: "+(e.reason&&(e.reason.stack||e.reason.message)||e.reason)))})()</script>'
python3 - "$HOOK" <<'PY'
import sys
p='/tmp/qadist/index.html'; s=open(p).read(); s=s.replace('<head>','<head>'+sys.argv[1],1); open(p,'w').write(s)
PY
echo built
