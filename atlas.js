// All positions are yard coordinates, with the first sorter at the origin.
export function atlas({a,data,idx,show,jump}){
 const {projects,wrecks,machines,items}=data
 let places=projects.map(([name,x,y,stages],id)=>{
 let i=idx(x,y),stage=a[i+8],req=stages[stage]
 return [name,x,y,req?items[req[0]]+' · '+a[i+5]+' / '+req[1]:'Complete',stage+' / 4']
 })
 let jammed=[],idle=[]
 for(let i=1024;i<a.length;i+=16){
 let k=a[i];if(!k||[1,4,13,16].includes(k))continue
 let [,u,v]=machines[k],missing=!a[i+5]?u:!a[i+6]?v:0
 if(!a[i+7]&&!missing)continue
 let x=(i-1024)/16%128-64,y=Math.floor((i-1024)/2048)-64
 let item=a[i+7]?a[i+(a[i+7]===2?3:2)]:missing
 ;(a[i+7]?jammed:idle).push([machines[k][0],x,y,(a[i+7]?'Blocked · ':'Needs ')+items[item],x+', '+y])
 }
 let destinations=[...places,...jammed,...idle]
 let rows=destinations.map(([name,x,y,info,badge],i)=>(i===4?'<h4>Line checks</h4>':'')+'<button class="list" data-dest="'+i+'"><span>'+name+'<small>'+info+'</small></span><b>'+badge+' ›</b></button>').join('')
 show('Yard map · '+a[8]+'/4 restored','<canvas id="overview" width="640" height="350"></canvas><small>Tap to travel · gold works sites · orange wire · green circuits</small><h4>Restoration projects</h4>'+rows,'atlas')
 let map=document.querySelector('#overview'),c=map.getContext('2d')
 c.fillStyle='#142427';c.fillRect(0,0,640,350)
 let span=36
 for(let i=1024;i<a.length;i+=16)if(a[i])span=Math.max(span,Math.abs((i-1024)/16%128-64)+4,Math.abs(Math.floor((i-1024)/2048)-64)+4)
 let scale=175/span
 c.translate(320,175);c.scale(scale,scale)
 c.fillStyle='#304345';c.fillRect(-62,-62,125,125)
 for(let x=-60;x<=60;x+=5)for(let y=-60;y<=60;y+=5){c.fillStyle='#65746d';c.fillRect(x,y,.35,.35)}
 for(let [x,y,k] of wrecks){c.fillStyle=k===14?'#f28643':'#76e7bc';c.beginPath();c.arc(x,y,1.45,0,Math.PI*2);c.fill()}
 for(let i=1024;i<a.length;i+=16)if(a[i]){
 let x=(i-1024)/16%128-64,y=Math.floor((i-1024)/2048)-64
 c.fillStyle=a[i]===16?'#ffbc49':a[i+7]?'#ff715c':a[i]===1?'#829594':'#fff5dc'
 let size=a[i]===16?3:a[i]===1?1:1.3
 c.fillRect(x-size/2,y-size/2,size,size)
 }
 map.onclick=e=>{let b=map.getBoundingClientRect();jump(((e.clientX-b.left)/b.width*640-320)/scale,((e.clientY-b.top)/b.height*350-175)/scale)}
 document.querySelectorAll('[data-dest]').forEach(b=>b.onclick=()=>{let [,x,y]=destinations[b.dataset.dest];jump(x,y,true)})
}
