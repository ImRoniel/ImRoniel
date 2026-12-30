import {writeFile,readFile} from 'node:fs/promises'
const env=process.env, demo=process.argv.includes('--preview')
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const save=(file,h,body)=>writeFile('assets/'+file+'.svg',`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${h}" viewBox="0 0 960 ${h}" font-family="monospace" fill="#ffe4e1"><rect width="960" height="${h}" rx="16" fill="#171214"/>${body}</svg>`)
const text=(x,y,t,size=18,color='#ffe4e1')=>`<text x="${x}" y="${y}" fill="${color}" font-size="${size}">${escape(t)}</text>`
async function json(url,opts){
 const response=await fetch(url,{...opts,signal:AbortSignal.timeout(20000)})
 if(!response.ok)throw Error('Provider response '+response.status)
 return response.json()
}
async function activity(){
 let weeks,metrics
 if(demo){
 weeks=Array.from({length:53},(_,x)=>({contributionDays:Array.from({length:7},(_,weekday)=>({weekday,contributionCount:Math.floor(7*Math.abs(Math.sin(x*13+weekday*7)*Math.cos(x*.25+weekday))**2)}))}))
 metrics=['—','—','—','—']
 }else{
 const result=await json('https://api.github.com/graphql',{method:'POST',headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query:`query {user(login:"ImRoniel"){ repositories(privacy:PUBLIC,ownerAffiliations:[OWNER]){totalCount} contributionsCollection{totalCommitContributions totalPullRequestContributions contributionCalendar{totalContributions weeks{contributionDays{weekday contributionCount}}}}}}`})})
 if(result.errors)throw Error('GitHub query failed')
 const user=result.data.user,c=user.contributionsCollection
 weeks=c.contributionCalendar.weeks
 metrics=[user.repositories.totalCount,c.totalCommitContributions,c.totalPullRequestContributions,c.contributionCalendar.totalContributions]
 }
 const tag=demo?'SAMPLE DATA':'PAST YEAR · PUBLIC REPOS CURRENT'
 await save('stats',140,text(22,29,tag,16,'#ed969c')+metrics.map((m,i)=>text(25+235*i,82,m,34)+text(25+235*i,115,['Public repos','Commits','Pull requests','Contributions'][i])).join(''))
 let tiles='',bars='',points=[],path=[],sum=weeks.map(w=>w.contributionDays.reduce((a,b)=>a+b.contributionCount,0))
 const n=weeks.length,step=918/n,max=Math.max(1,...weeks.flatMap(w=>w.contributionDays.map(d=>d.contributionCount)))
 for(let x=0;x<n;x++){
 const X=20+x*step
 points.push(X+','+(143-87*sum[x]/Math.max(1,...sum)))
 for(let y=0;y<7;y++){
 const count=weeks[x].contributionDays.find(d=>d.weekday===y)?.contributionCount??0
 const level=Math.ceil(4*Math.sqrt(count/max)),color=['#36242b','#6e303c','#993844','#cf5260','#ff9b9d'][level]
 tiles+='<rect x="'+X+'" y="'+(48+y*17)+'" width="15" height="15" rx="3" fill="'+color+'"/>'
 const h=4+level*13
 bars+='<g transform="translate('+(125+15*x-15*y)+' '+(257+2.55*(x+y)-h)+')"><path fill="#793746" d="M-14 0L0 4V'+(h+4)+'L-14 '+h+'Z"/><path fill="#53212d" d="M14 0L0 4V'+(h+4)+'L14 '+h+'Z"/><path fill="'+color+'" d="M-14 0L0 -4L14 0L0 4Z"/></g>'
 }}
 for(let y=0;y<7;y++)for(let x=0;x<n;x++)path.push((27.5+(y%2?n-1-x:x)*step)+','+(55.5+y*17))
 const track='M'+path.join(' L')+' H948 V38 H10 V55.5 Z'
 await save('snake',185,text(20,27,'CONTRIBUTION SNAKE'+(demo?' / SAMPLE DATA':''),17,'#f19b9e')+tiles+`<style>@keyframes crawl{to{stroke-dashoffset:-1000}}.body{animation:crawl 34s linear infinite}@media(prefers-reduced-motion:reduce){.body{animation:none}}</style>`+['#b63642','#ef9195','#ffe4e1'].map((color,i)=>`<path class="body" d="${track}" pathLength="1000" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="10 990" stroke-dashoffset="${-10*i}" style="animation-delay:${-i*.34}s" />`.replace('stroke-dashoffset="'+(-10*i)+'"','stroke-dashoffset="0"')).join(''))
 await save('calendar',440,text(20,30,'WEEKLY ACTIVITY'+(demo?' / SAMPLE DATA':''),17,'#f19b9e')+'<polygon fill="#57232e" points="20,150 '+points.join(' ')+' '+(20+(n-1)*step)+',150"/><polyline fill="none" stroke="#ff9fa4" stroke-width="3" points="'+points.join(' ')+'"/>'+text(20,192,'CONTRIBUTION CALENDAR',17,'#f19b9e')+bars)
}
async function music(){
 let title='Spotify disconnected',artist='No listening data shared'
 if(!demo&&env.SPOTIFY_REFRESH_TOKEN&&env.SPOTIFY_CLIENT_ID&&env.SPOTIFY_CLIENT_SECRET){
 const auth=Buffer.from(env.SPOTIFY_CLIENT_ID+':'+env.SPOTIFY_CLIENT_SECRET).toString('base64')
 const token=await json('https://accounts.spotify.com/api/token',{method:'POST',headers:{Authorization:'Basic '+auth},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:env.SPOTIFY_REFRESH_TOKEN})})
 const data=await json('https://api.spotify.com/v1/me/player/recently-played?limit=1',{headers:{Authorization:'Bearer '+token.access_token}})
 const track=data.items[0]?.track
 title=track?.name??'No recent track'
 artist=track?.artists.map(a=>a.name).join(', ')??''
 }
 const trim=s=>Array.from(s).slice(0,42).join('')
 await save('music',136,'<circle cx="70" cy="68" r="43" fill="#e68787"/><path d="M44 56Q71 45 96 59 M47 68Q70 59 93 71 M52 80Q70 74 89 83" stroke="#171214" stroke-width="6" stroke-linecap="round" fill="none"/>'+text(140,32,'SPOTIFY / LAST PLAYED',16,'#f19b9e')+text(140,74,trim(title),27)+text(140,108,trim(artist),20))
}
await activity()
await music()
