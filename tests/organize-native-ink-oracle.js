/* Browser-only negative control, read-only: contrast ink from the pinned
 * native renderer with the same arrow's waypoint polyline. Returns no user data. */
async () => {
  const base={id:"wire",type:"arrow",x:0,y:0,width:400,height:200,strokeWidth:4,roughness:1,roundness:{type:2},angle:0,
    seed:728,strokeStyle:"solid",strokeColor:"#253443",backgroundColor:"transparent",fillStyle:"solid",opacity:100,
    version:1,versionNonce:7,isDeleted:false,locked:false,frameId:null,groupIds:[],boundElements:[],startArrowhead:null,endArrowhead:"arrow",
    startBinding:{elementId:"s",mode:"orbit",fixedPoint:[1,.5]},endBinding:{elementId:"t",mode:"orbit",fixedPoint:[0,.5]},
    points:[[0,0],[180,0],[180,180],[360,180]],elbowed:false};
  const rect={...base,type:"rectangle",id:"obstacle",x:0,y:0,width:1,height:1,strokeWidth:.5,roughness:0,roundness:null,points:undefined,startBinding:undefined,endBinding:undefined};
  const toLine=(p,a,b)=>{const x=b[0]-a[0],y=b[1]-a[1],u=Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y)));return Math.hypot(p[0]-a[0]-u*x,p[1]-a[1]-u*y);};
  // Pick a pixel on the real native curve, as far from every mathematical
  // polyline segment as possible. The verifier does not use this sampling.
  let hit=null;const ctx=document.createElement("canvas").getContext("2d");
  for(const d of RevFitMetrics.ink(base)){
    const path=new Path2D();ctx.lineWidth=d.width;let last=null;
    for(const {op,data} of d.ops){
      if(op==="move"){last=data;path.moveTo(...data);continue;}
      if(op==="lineTo"){path.lineTo(...data);last=data;continue;}
      path.bezierCurveTo(...data);const [x,y,c,d,ex,ey]=data;
      for(let i=1;i<20;i++){const t=i/20,u=1-t,p=[u**3*last[0]+3*u*u*t*x+3*u*t*t*c+t**3*ex,u**3*last[1]+3*u*u*t*y+3*u*t*t*d+t**3*ey];
        const diff=Math.min(...base.points.slice(1).map((v,j)=>toLine(p,base.points[j],v)));
        if(ctx.isPointInStroke(path,p[0],p[1])&&(!hit||diff>hit.diff))hit={point:p,diff};
      }last=[ex,ey];
    }
  }
  if(!hit||hit.diff<8)throw Error("The native curve witness did not distinguish the polyline.");
  const probe={...rect,x:hit.point[0]-.5,y:hit.point[1]-.5};
  async function checked(wall,wire,expected){try{await RevEditorOrganize.verifyRoutes([wire,wall],new Map(),[wire.id]);if(expected)throw Error("A real collision was missed.");}
    catch(e){if(!expected||!e.organizeInkConflict||e.obstacleId!==wall.id||e.arrowId!==wire.id)throw e;}}
  await checked(probe,base,true);await checked(probe,{...base,roundness:null,roughness:0,strokeWidth:1},false);
  await checked({...rect,x:800,y:900},base,false);
  const thick={...base,points:[[0,0],[120,0]],roundness:null,roughness:0,strokeWidth:20,width:120,height:0,startArrowhead:null,endArrowhead:null};
  await checked({...rect,x:60,y:8},thick,true);await checked({...rect,x:60,y:8},{...thick,strokeWidth:1},false);
  return {witnessDistanceFromEveryWaypointSegment:+hit.diff.toFixed(3),insideActualNativeInk:true,controls:5};
}
