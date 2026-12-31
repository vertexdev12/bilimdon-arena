#!/bin/bash
# Java va JS takrorlash hisobi bir xilligini 20 000 tasodifiy holatda tekshiradi.
set -e; cd "$(dirname "$0")/.."; t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
javac -d "$t" android/src/uz/kundalik/app/Recur.java test/RecurCheck.java
for tz in Asia/Tashkent Europe/Berlin; do
TZ=$tz node -e '
const L=require("./app/logic.js"),R=["none","day","week","month","year"],i=[],o=[];
for(let n=0;n<20000;n++){const a=new Date(2026+Math.random()*4|0,Math.random()*12|0,1+Math.random()*31|0,8+Math.random()*14|0,Math.random()*60|0).getTime(),r=R[n%5],f=a+Math.floor((Math.random()*1.2-.1)*864e5*3000);i.push(a+" "+r+" "+f);o.push(String(L.next(a,r,f)))}
require("fs").writeFileSync(process.argv[1]+"/in",i.join("\n"));require("fs").writeFileSync(process.argv[1]+"/js",o.join("\n")+"\n")' "$t"
TZ=$tz java -Duser.timezone=$tz -cp "$t" uz.kundalik.app.RecurCheck < "$t/in" > "$t/java"; cmp "$t/js" "$t/java" && echo "$tz: bir xil"
done
