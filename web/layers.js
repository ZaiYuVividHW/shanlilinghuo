// One elevation archive feeds both the terrain mesh and the hypsometric tint.
const lighting={A:.39,B:.64,C:.90};
function mapStyle(pref,pack){
  const night=pref.theme==='night',col=(a,b)=>night?b:a;
  const paper=col('#ece9d9','#24363c'),ink=col('#223531','#f0f2dc'),halo=col('#fffef1','#142329');
  const water=col('#73b9d4','#296388'),summit=col('#773e27','#ffcb9c');
  const zoom=(...stops)=>['interpolate',['linear'],['zoom'],...stops];
  const kind=['get','k'],h=['get','h'],major=['==',['%',h,100],0];
  const k=n=>['==',kind,n],name=['get','n'];
  function src(id,minzoom,maxzoom){
    return {type:'vector',tiles:['yan://'+id+'/{z}/{x}/{y}'],minzoom,maxzoom,bounds:pack.bounds};
  }
  const dem={...src('d',7,12),type:'raster-dem',encoding:'terrarium',tileSize:256};
  const layers=[];
  function layer(id,type,source,paint,filter,minzoom=0,layout={}){
    const spec={id,type,paint,minzoom,layout};
    if(source)Object.assign(spec,['elevation','shade','position'].includes(source)?{source}:
      {source:source==='iso'?'curves':'features','source-layer':source});
    if(filter)spec.filter=filter;
    layers.push(spec);
  }
  function line(id,source,color,width,filter,min=0,extra={}){
    layer(id,'line',source,{'line-color':color,'line-width':width,...extra},filter,min,
      {'line-cap':'round','line-join':'round'});
  }
  function label(id,source,text,color,size,filter,min,layout={},paint={}){
    layer(id,'symbol',source,{'text-color':color,'text-halo-color':halo,'text-halo-width':1.45,...paint},
      filter,min,{'text-field':text,'text-size':size,'text-padding':4,'text-max-width':10,...layout});
  }
  layer('paper','background',null,{'background-color':paper});
  const colors={
    autumn:['#f3eedc','#e8e6cc','#d6dcb5','#c6ce9d','#bcc08f','#cdb381','#d9b48c','#f4e8cd','#41423d','#fff3cc','#7a7058'],
    ink:['#f2f2ed','#e7ece6','#d7e2da','#bfd2c9','#adbfba','#a2b4b3','#c0c7c5','#f2f1e9','#243d48','#fafaf6','#566469'],
    linen:['#f4eddd','#efe6d0','#e9dbbe','#e0d0ae','#dbc29c','#d7b189','#d3a683','#f5e2c3','#51463b','#fff9eb','#83684b'],
    meadow:['#edf2dc','#e5efce','#cfe4b0','#b2d397','#a8cb88','#c1d690','#d3c8a4','#f1eee5','#324640','#fffbdc','#637b5d'],
    night:['#172734','#192e40','#213a4e','#26465e','#345571','#4a657c','#6b7f91','#a6b4bf','#030c21','#879eb8','#283d59']
  };
  const palette=colors[pref.theme]||colors.autumn;
  const ramp=[0,70,180,440,790,1150,1650,2300].flatMap((h,i)=>[h,palette[i]]);
  layer('tint','color-relief','shade',{'color-relief-color':['interpolate',['linear'],['elevation'],...ramp]});
  layer('light','hillshade','shade',{'hillshade-exaggeration':lighting[pref.lightMode]??lighting.B,'hillshade-illumination-anchor':'map',
    'hillshade-illumination-direction':315,'hillshade-shadow-color':palette[8],
    'hillshade-highlight-color':palette[9],'hillshade-accent-color':palette[10]});
  if(pref.shade===false)layers.at(-1).layout.visibility='none';
  layer('lakes','fill','land',{'fill-color':water},k(0));
  line('rivers','river',water,zoom(8,.7,13,2,17,5),k(0));
  line('creeks','river',water,zoom(11,.65,16,2),k(1));
  const dense=pref.contours==='dense';
  line('contour','iso',col('#795b37','#c2b596'),['case',major,1,.65],
    pref.contours==='major'?major:null,10,{'line-opacity':zoom(10,.2,12,['case',major,.48,dense?.32:0],14,['case',major,.55,.34])});
  line('rail','rail',col('#827f77','#959eac'),zoom(10,.65,14,1.45,17,3),null,10);
  line('ties','rail',col('#fbf9ee','#192a38'),zoom(11,.4,16,1.4),null,12,{'line-dasharray':[4,4]});
  const roadEdge=col('#a99a7f','#192833'),paved=col('#fffdf6','#9ba8b3');
  const visibleRoad=['!', ['has','t']],subtype=['get','p'],vis=['coalesce',['get','v'],0];
  const path=n=>['==',subtype,n];
  const dashed=(a,b)=>['step',['zoom'],['literal',a],15,['literal',b]];
  const pathRules=[
    ['path-known',['all',path(1),['in',vis,['literal',[1,2]]]],'#974320','#ffb276',null,12,2.3],
    ['path-mid',['all',path(1),['==',vis,3]],'#ad5425','#ffbb7d',dashed([4,2],[2.5,1.5]),12,2.1],
    ['path-faint',['all',path(1),['>=',vis,4]],'#aa3153','#ffa1b6',dashed([1,2.3],[.65,1.9]),12,2],
    ['path-unknown',['any',['all',path(1),['==',vis,0]],['all',k(6),['!', ['has','p']]]],'#725685','#d7b8fa',dashed([2.5,2],[1.5,1.8]),12,1.9],
    ['cart',path(3),'#826135','#e5c295',dashed([6,1.5],[3,1]),12,3],
    ['walk',path(2),'#886d58','#e0ccbc',null,13,1.6],
    ['cycle',path(5),'#136a77','#70e5ed',null,13,2.2],
    ['horse',path(6),'#785832','#dec69c',[4,2,1,2],13,2.2],
    ['steps',path(4),'#523f33','#ffe5bc',[.6,.7],14,3.5]
  ];
  for(const [id,test,day,dark,dash,min,width] of pathRules){
    line(id,'road',col(day,dark),zoom(12,.95,14,width*.77,17,width*1.18),['all',visibleRoad,test],min,
      {'line-opacity':zoom(12,.68,13,.92,15,1),...(dash?{'line-dasharray':dash}:{})});
    if(id==='steps')layers.at(-1).layout['line-cap']='butt';
  }
  line('tunnel','road',col('#725f64','#cfc7db'),zoom(10,1.4,14,2.7,17,6),tunnelFilter(pref.three),9,{'line-dasharray':[3,2],'line-opacity':.55});
  for(const [id,filter,min,width,color] of [
    ['street',['all',['>=',kind,4],['<',kind,6]],12,[12,.65,14,2.4,17,8],paved],
    ['county',k(3),10,[10,.7,14,3.3,17,10],paved],
    ['artery',k(2),9,[9,.7,13,2.9,17,13],col('#ffedbb','#d9bd89')],
    ['main',k(1),8,[8,.8,13,3.5,17,14],col('#ffda83','#e7ac68')],
    ['express',k(0),7,[7,1,12,3,17,15],col('#f8ad61','#d88057')]
  ]){
    line(id+'-edge','road',roadEdge,zoom(...width.map((n,i)=>i%2?n+(n<1?.55:1.45):n)),['all',visibleRoad,filter],min,{'line-opacity':.7});
    line(id,'road',color,zoom(...width),['all',visibleRoad,filter],min);
  }
  layer('precision','fill','position',{'fill-color':'#228ff5','fill-opacity':.21,'fill-outline-color':'#1481ee'},['==',['geometry-type'],'Polygon']);
  label('city','place',name,ink,zoom(7,14,11,18,15,20),k(0),7,{'text-padding':12},{'text-halo-width':2});
  label('town','place',name,ink,zoom(9,12,13,16),k(2),9);
  label('peaks','place',['concat','▲ ',name],summit,zoom(10,11,14,14),k(3),10);
  label('village','place',name,ink,zoom(11,11,14,14,17,16),k(4),11);
  label('poi','place',name,col('#244e43','#c8e8e2'),zoom(12,11,15,14),['>=',kind,5],12);
  label('routes','road',name,col('#654932','#ffe4b2'),12,['all',['has','n'],['<=',kind,3]],12,
    {'symbol-placement':'line','symbol-spacing':400,'text-pitch-alignment':'viewport'});
  if(pref.three)layers.at(-1).filter.push(['!', ['has','t']]);
  label('lanes','road',name,ink,11,['all',['has','n'],['>',kind,3]],15,
    {'symbol-placement':'line','symbol-spacing':350,'text-pitch-alignment':'viewport'});
  if(pref.three)layers.at(-1).filter.push(['!', ['has','t']]);
  label('heights','iso',['to-string',h],col('#674d35','#ffe7bd'),11,major,12,
    {'symbol-placement':'line','symbol-spacing':1200,'text-pitch-alignment':'viewport','text-padding':32,'text-max-angle':24},{'text-halo-width':1});
  for(const l of layers)if(l.source==='curves' && (pref.contours==='off'||(l.id==='heights'&&pref.heights===false)))l.layout.visibility='none';
  layer('here','circle','position',{'circle-radius':7,'circle-color':['case',['==',['get','status'],'stale'],'#858585','#137bff'],
    'circle-stroke-width':2,'circle-stroke-color':'#ffffff'},['==',['geometry-type'],'Point']);
  const sources={features:src('v',7,13),curves:src('c',10,12),shade:dem,elevation:{...dem},
    position:{type:'geojson',data:{type:'FeatureCollection',features:[]}}};
  if(pref.three){
    for(const l of layers)if(l.type==='symbol'&&!['city','town','peaks'].includes(l.id)){
      l.paint['text-opacity']=.94;
    }
  }
  const style={version:8,sources,layers,transition:{duration:0,delay:0}};
  if(pref.three){
    const haze=col('#ebeee9','#253645');
    style.sky={'sky-color':haze,'horizon-color':haze,'fog-color':haze,'fog-ground-blend':.05,'horizon-fog-blend':.77,'sky-horizon-blend':.6};
  }
  if(pref.three)style.terrain={source:'elevation',exaggeration:pref.factor};
  return style;
}
