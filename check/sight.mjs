import assert from 'node:assert/strict';
import fs from 'node:fs';
const build=Function('maplibregl',fs.readFileSync('web/tunnels.js','utf8')+';return tunnelSight')({MercatorCoordinate:{fromLngLat:p=>p}});
const Q=1048576;
const d={dim:256,stride:258,data:new Uint32Array(258*258),max:520};
const tm={getRenderableIds:()=>[1],getTileByID:()=>({dem:d,tileID:{canonical:{x:0,y:0,z:12}}})};
const m={terrain:{tileManager:{tileManager:tm}},style:{tileManagers:{}}};
const camera={getCameraAltitude:()=>450,getCameraLngLat:()=>({x:190/Q,y:100/Q})};
function test(name,profile,expected){
 for(let j=0;j<258;j++)for(let i=0;i<258;i++){
   const h=Math.round(profile(i-1))+32768;
   d.data[j*258+i]=(h>>8)|((h&255)<<8)|0xff000000;
 }
 const seen=build(m,camera,1.5)(10/Q,100/Q,120);
 assert.equal(seen,expected,name);
 console.log(name,seen);
}
test('one cover',x=>Math.max(50,350-4*Math.abs(23-x)),true);
test('open valley and a second cover',x=>Math.max(50,350-7*Math.abs(23-x),375-6*Math.abs(121-x)),false);
test('connected crests over a saddle',x=>Math.max(278,430-6*Math.abs(23-x),375-6*Math.abs(121-x)),false);
test('low foreground under the ray',x=>Math.max(50,350-7*Math.abs(23-x),192-6*Math.abs(121-x)),true);
tm.getRenderableIds=()=>[];
test('missing terrain',()=>0,false);

