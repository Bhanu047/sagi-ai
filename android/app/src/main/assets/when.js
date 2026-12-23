'use strict';
const When=(()=>{
 // ---- understanding times like "tomorrow at 5" or "in 20 minutes"
 const DAYS=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'],MON=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'],NUM={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,fifteen:15,twenty:20,thirty:30,forty:40,'forty-five':45};
 const N='(\\d+|'+Object.keys(NUM).sort((a,b)=>b.length-a.length).join('|')+')',n=s=>/^\d/.test(s)?+s:NUM[s.toLowerCase()];
 function when(text,now=new Date()){let t=' '+text+' ',m,day=null,h=null,min=0,mer='',part='',rel=null;
  const eat=re=>{m=t.match(re);if(m)t=t.replace(m[0],' ');return m};
  if(eat(/\b(?:in|after) half an hour\b/i))rel=30;else if(eat(/\b(?:in|after) an hour and a half\b/i))rel=90;
  else if(eat(new RegExp('\\b(?:in|after|within) (?:about |the next )?'+N+' ?(minute|min|hour|hr|day|week)s?\\b(?: from now| later)?','i')))rel=n(m[1])*({m:1,h:60,d:1440,w:10080})[m[2][0].toLowerCase()];else if(eat(new RegExp('\\b'+N+' ?(minute|min|hour|hr)s? (?:from now|later)\\b','i')))rel=n(m[1])*({m:1,h:60})[m[2][0].toLowerCase()];
  if(rel!=null)return{at:new Date(now.getTime()+rel*6e4),rest:t};
  const plus=d=>{const x=new Date(now);x.setHours(0,0,0,0);x.setDate(x.getDate()+d);return x};
  if(eat(/\b(?:the )?day after tomorrow\b/i))day=plus(2);else if(eat(/\btomorrow\b/i))day=plus(1);else if(eat(/\btoday\b/i))day=plus(0);else if(eat(/\btonight\b/i)){day=plus(0);part='night'}
  else if(eat(new RegExp('\\b(?:on |this )?(next )?('+DAYS.join('|')+')\\b','i'))){let d=(DAYS.indexOf(m[2].toLowerCase())-now.getDay()+7)%7;day=plus(d);day.week=d===0}
  else if(eat(new RegExp('\\b(?:on )?(?:the )?(?:('+MON.join('|')+')[a-z]* (\\d{1,2})(?:st|nd|rd|th)?|(\\d{1,2})(?:st|nd|rd|th)? (?:of )?('+MON.join('|')+')[a-z]*)(?:,? (\\d{4}))?\\b','i'))){const mo=MON.indexOf((m[1]||m[4]).toLowerCase()),d=+(m[2]||m[3]);day=new Date(m[5]?+m[5]:now.getFullYear(),mo,d);if(!m[5]&&day<plus(0))day.setFullYear(day.getFullYear()+1)}
  if(eat(/\b(?:in the |this )?(morning|afternoon|evening)\b/i)||eat(/\bat (night)\b/i))part=m[1].toLowerCase();
  if(eat(/\b(?:at |by )?(?:12 )?(noon|midnight)\b/i)){h=m[1].toLowerCase()==='noon'?12:0;mer='x';if(h===0&&!day)day=plus(1);else if(h===0){day=new Date(day);day.setDate(day.getDate()+1)}}
  else if(eat(new RegExp('\\b(?:at |by |around )?'+N+'(?:[:.](\\d{2}))? ?(a|p)\\.?m\\b\\.?','i'))){h=n(m[1]);min=+(m[2]||0);mer=m[3].toLowerCase()}
  else if(eat(new RegExp('\\b(?:at|by|around) '+N+"(?:[:.](\\d{2}))?(?: ?o'?clock)?(?=\\s*(?:$|[,.!?]|(?:to|that|about|for|on|and|if|when|with|i)\\b))",'i'))){h=n(m[1]);min=+(m[2]||0)}
  else if(eat(/\b(\d{1,2}):(\d{2})\b/)){h=+m[1];min=+m[2]}
  if(h==null&&!day&&!part)return{at:null,rest:t};if(h>24||min>59||(mer&&mer!=='x'&&(h>12||h<1)))return{at:null,rest:text};
  const base=day||plus(0),mk=(H,add=0)=>{const x=new Date(base);x.setDate(x.getDate()+add);x.setHours(H,min,0,0);return x};let at;
  if(h==null)at=mk({morning:9,afternoon:14,evening:18,night:20}[part]||9);
  else if(mer==='a')at=mk(h%12);else if(mer==='p')at=mk(h%12+12);else if(mer==='x'||h>12||h===0)at=mk(h);
  else if(part)at=mk(part==='morning'?h%12:h===12&&part!=='afternoon'?0:h%12+12);
  else if(day&&day>now)at=mk(h<7?h+12:h);
  else{const c=[mk(h%12),mk(h%12+12)].filter(x=>x>now);at=c.find(x=>x.getHours()>=7&&x.getHours()<23)||(day?c[0]:null)||(()=>{const x=mk(h<7?h+12:h);if(x<=now)x.setDate(x.getDate()+1);return x})()}
  if(at<=now){if(day?.week)at.setDate(at.getDate()+7);else if(!day)at.setDate(at.getDate()+1)}
  return{at,rest:t}}
 const tidy=s=>{s=s.replace(/\s+/g,' ').replace(/\s+([,.!?])/g,'$1').replace(/^[\s,.]*(?:(?:to|that|about|for|of)\s+)?/i,'').replace(/[\s,.!]+(?:at|by|please)?[\s,.!]*$/i,'').trim();return s.replace(/^./,c=>c.toUpperCase())};
 const nice=d=>{d=new Date(d);const a=new Date;a.setHours(0,0,0,0);const k=Math.round((new Date(d).setHours(0,0,0,0)-a)/864e5),t=d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}).replace(':00','');return(k===0?'today':k===1?'tomorrow':k===-1?'yesterday':d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}))+' at '+t};
return{when,tidy,nice}})();
