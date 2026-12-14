"""Small reproducible patches against the project's unmodified MapLibre GL JS 5.24.1.
All edits are confined to the shipped 0.7.1 bundle. Fail on upstream drift."""
from pathlib import Path
import hashlib
root=Path(__file__).resolve().parents[1]
src=root/'node_modules/maplibre-gl/dist/maplibre-gl.js'
assert hashlib.sha256(src.read_bytes()).hexdigest()=='a9c9e2aa36d4d5b63b131f27c1272f1a28883eeecc0eddd1e0dbfae4033bc7c9'
s=src.read_text(encoding='utf8')
def once(before,after):
    global s
    if s.count(before)!=1:raise ValueError('Version mismatch: '+before)
    s=s.replace(before,after)
# Don't collect inertia samples. Wheel events also apply their complete delta in one update.
once("e.noInertia||this._inertia.record(e),","")
once('this._smoothOutEasing(200)','this._smoothOutEasing(1)')
once('Math.min((e+5)/200,1)','1')
# Bound terrain coverage at grazing angles.
once("this._helper._farZ=1.01*(Math.cos(Math.PI/2-i)*m+s)",
     "this._helper._farZ=Math.min(1.01*(Math.cos(Math.PI/2-i)*m+s),Math.max(3.8*this.cameraToCenterDistance,1.35*s))")
# Fog is continuous in camera-space depth, not tied to tile identifiers or zoom stops.
once('p=n.calculateFogMatrix(o.tileID.toUnwrapped()),m=Wi(_,p,e.style.sky,n.pitch,a)',
     'p=globalThis.yanFogParams(n),m=Wi(_,p,e.style.sky,n.pitch,a)')
once('vec4 pos=u_fog_matrix*vec4(a_pos3d.xy,ele,1.0);v_fog_depth=pos.z/pos.w*0.5+0.5;',
     'float d=max(0.0,gl_Position.w*u_fog_matrix[0].x-u_fog_matrix[0].y);v_fog_depth=d*d/(1.0+d*d);')
once('u_fog_ground_blend_opacity:r?0:o?o.calculateFogBlendOpacity(a):0','u_fog_ground_blend_opacity:r?0:i[2]')
# The horizon and haze have the same colour. Blend RGB with a quadratic light approximation.
start=s.index('if (!u_is_globe_mode && u_fog_ground_blend_opacity > 0.0 && v_fog_depth > u_fog_ground_blend)')
end=s.index('} else {fragColor=surface_color;}',start)+len('} else {fragColor=surface_color;}')
s=s[:start]+('float fogMix=clamp(v_fog_depth*u_fog_ground_blend_opacity,0.0,1.0);'
            'fragColor=vec4(sqrt(mix(surface_color.rgb*surface_color.rgb,u_fog_color.rgb*u_fog_color.rgb,fogMix)),surface_color.a);')+s[end:]
# Each z12 elevation source has 256x256 samples. Keep one vertex per source
# sample for overzoomed tiles; never decimate the source DEM in the foreground.
once('s=`m_${a?"n":""}_${r?"s":""}`','yanGrid=Math.max(8,this.meshSize>>Math.max(0,e.canonical.z-13)),s=`m_${a?"n":""}_${r?"s":""}_${yanGrid}`')
once('h=this.meshSize,u=t.a6/h','h=yanGrid,u=t.a6/h')
# Ask the CPU for the actual child height bounds before drawing, without GL uploads.
once('getMinMaxElevation(e){const t=this.getTerrainData(e).tile,',
     'getMinMaxElevation(e){const t=this.tileManager.getSourceTile(e,true);if(t?.dem&&e.canonical.z>t.tileID.canonical.z)return globalThis.yanBounds(t,e,this.exaggeration);const ')
# Render cached terrain textures first. Avoid losing all cache hits when the
# visible tile count exceeds the 30 texture pool on wide displays.
once("i=this._stacks[e]||[];for(const a of this._renderableTiles){",
     '''i=this._stacks[e]||[];
     const cached=[],pending=[];
     for(const tile of this._renderableTiles){
       const ref=tile.rtt[e];
       (ref&&this.pool.getObjectForId(ref.id).stamp===ref.stamp?cached:pending).push(tile);
     }
     for(const a of cached.concat(pending)){''')
# Only regenerate mip levels when the underlying draped texture has actually changed.
once("this.pool.stampObject(s),a.rtt[e]=", "this.pool.stampObject(s),s.texture.yanDirty=!0,a.rtt[e]=")
once("s.bindTexture(s.TEXTURE_2D,u.texture);const _=t.getMeshFrameDelta",
     """s.bindTexture(s.TEXTURE_2D,u.texture);if(u.yanDirty){
       s.texParameteri(s.TEXTURE_2D,s.TEXTURE_MAX_LEVEL,4);
       s.generateMipmap(s.TEXTURE_2D);
       s.texParameteri(s.TEXTURE_2D,s.TEXTURE_MIN_FILTER,s.LINEAR_MIPMAP_LINEAR);
       u.yanDirty=false;
     }const _=t.getMeshFrameDelta""")
# A neighbouring source that becomes empty also invalidates an old tile image.
once('i&&i!==e.rttFingerprint[t]&&(e.rtt=[])','i!==e.rttFingerprint[t]&&(e.rtt=[])')
# Retain a coarser shade tile for fast zoom-out. Suppress it from drawing
# until MapLibre selects it as fallback, or overlapping layers would double-shade.
once("n=Le(this._source.type);n&&this._rasterFadeDuration", """
n=Le(this._source.type);
if(this.id==="shade" && i){
  this.yanWarm=new Set();
  for(const id of o){
    if(id.canonical.z<this._source.minzoom+2)continue;
    const parent=id.scaledTo(id.canonical.z-2);
    if(!s[parent.key]){
      this._addTile(parent);
      s[parent.key]=parent;
      this.yanWarm.add(parent.key);
    }
  }
}else this.yanWarm=null;
n&&this._rasterFadeDuration""")
once("return this._inViewTiles.getRenderableIds(null===(t=this.transform)||void 0===t?void 0:t.bearingInRadians,e)",
     "const ids=this._inViewTiles.getRenderableIds(null===(t=this.transform)||void 0===t?void 0:t.bearingInRadians,e);return this.yanWarm?ids.filter(k=>!this.yanWarm.has(k)):ids")
# Read one RGBA word per elevation sample on little-endian Windows / Android.
once("const n=new Uint8Array(this.data.buffer),r=4*this._idx(t,e);return this.unpack(n[r],n[r+1],n[r+2])",
     "const n=this.data[this._idx(t,e)];return this.unpack(n&255,(n>>>8)&255,(n>>>16)&255)")
once("backfillBorder(t,e,n){if(this.dim", "backfillBorder(t,e,n){globalThis.yanInvalidate?.(this);if(this.dim")
# Most source/terrain pairs are disjoint. Reject them before allocating
# a cloned tile ID and projection matrix. Preserve all three valid cases.
once("const a=this._tiles[o].tileID,r=e.clone(),s=t.bj();if(a.canonical.equals(e.canonical))",
     '''const a=this._tiles[o].tileID;
     const same=a.canonical.equals(e.canonical),child=!same&&a.canonical.isChildOf(e.canonical);
     if(!same&&!child&&!e.canonical.isChildOf(a.canonical))continue;
     const r=e.clone(),s=t.bj();if(same)''')
once("else if(a.canonical.isChildOf(e.canonical)){const i=a.canonical.z-e.canonical.z",
     "else if(child){const i=a.canonical.z-e.canonical.z")
# Synchronous local CJK distance fields can occupy a frame in one burst.
# Share a short task budget across concurrent tile requests; keep cache hits immediate.
once("for(const o of e[i])t.push(this._getAndCacheGlyphsPromise(i,o));",
     '''for(const o of e[i]){
       if(this.entries[i]?.glyphs[o]===undefined){
         while(this.yanPause)yield this.yanPause;
         if(!this.yanSlice){
           this.yanSlice=performance.now();
           setTimeout(()=>{this.yanSlice=0},0)
         }else if(performance.now()-this.yanSlice>=4){
           this.yanPause=(globalThis.scheduler?.yield?.()||new Promise(done=>setTimeout(done,0)))
              .finally(()=>{this.yanPause=null;this.yanSlice=0});
           yield this.yanPause;
         }
       }
       t.push(this._getAndCacheGlyphsPromise(i,o));
     }''')
out=root/'web/maplibre-gl.js'
out.write_text(s,encoding='utf8')
print('MapLibre 5.24.1',hashlib.sha256(src.read_bytes()).hexdigest(),hashlib.sha256(out.read_bytes()).hexdigest())

