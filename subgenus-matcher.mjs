// Scientific-name normalization requires evidence in the local index.
// Latin gender endings are suggestions, not new synonym assertions.
export function latinEndingForms(word){
  const m=word.match(/(?:us|um|a|is|e|ii|i)$/u);
  if(!m||word.length-m[0].length<4)return [];
  const group=[["us","um","a"],["is","e"],["ii","i"]].find(g=>g.includes(m[0]));
  return group.filter(s=>s!==m[0]).map(s=>word.slice(0,-m[0].length)+s);
}
export function resolveSubgenus({parents,subgenus,epithet,find,genusFamilies}){
  const subFamilies=genusFamilies(subgenus);
  if(!subFamilies.size)return null;
  const compatible=parents.filter(parent=>[...genusFamilies(parent)].some(f=>subFamilies.has(f)));
  if(!compatible.length)return null;
  const byId=new Map();
  const register=(names,review)=>{
    for(const name of names)for(const id of find(name)){
      if(!byId.has(id))byId.set(id,{id,name,review});
    }
  };
  // Prefer a documented combination under the original genus. If both
  // combinations name different taxa, retain both and require review.
  const allGenus=[...new Set([...compatible,subgenus])];
  register(allGenus.map(g=>g+" "+epithet),false);
  if(!byId.size)register(allGenus.flatMap(g=>latinEndingForms(epithet).map(e=>g+" "+e)),true);
  if(!byId.size)return null;
  const matches=[...byId.values()],ids=matches.map(m=>m.id);
  return {ids,matches,inferred:matches[0].name,review:matches.length>1||matches.some(m=>m.review),
    reason:matches.length>1?"Conflicting parenthesized genus combinations":matches[0].review?"Possible Latin gender-ending variation":undefined,
    genus:compatible.find(g=>matches[0].name.startsWith(g+" "))||subgenus};
}
