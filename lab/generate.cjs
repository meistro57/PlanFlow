const fs=require('node:fs');
const path=require('node:path');
const G=require('./generator.cjs');
function flag(argv,name){const i=argv.indexOf(name);return i>=0?argv[i+1]:null}
async function main(argv){
 const args=argv.slice(2),out=path.resolve(flag(args,'--out')||'accuracy-lab-out');
 fs.mkdirSync(out,{recursive:true});
 const tier=flag(args,'--tier'),seed=flag(args,'--seed'),id=flag(args,'--id');
 let specs;
 if(tier){specs=[{id:id||`${tier}-${seed||G.DEFAULT_SEEDS[id]||61001}`,tier,seed:Number(seed??G.DEFAULT_SEEDS[id]??61001)}]}
 else specs=G.defaultCorpus();
 const written=[];
 for(const spec of specs){
  const fx=await G.generateFixture(spec);
  const pdf=path.join(out,fx.filename),man=path.join(out,`${fx.id}.manifest.json`);
  fs.writeFileSync(pdf,fx.bytes);fs.writeFileSync(man,JSON.stringify(fx.manifest,null,2)+'\n');
  written.push({id:fx.id,tier:fx.tier,seed:fx.seed,pdf:path.relative(process.cwd(),pdf),manifest:path.relative(process.cwd(),man),bytes:fx.bytes.length});
 }
 fs.writeFileSync(path.join(out,'corpus.json'),JSON.stringify({schema:G.MANIFEST_SCHEMA,version:G.VERSION,fixtures:written},null,2)+'\n');
 for(const w of written)console.log(`${w.id} [${w.tier}] seed=${w.seed} -> ${w.pdf} (${w.bytes} bytes), ${w.manifest}`);
}
if(require.main===module)main(process.argv).catch(e=>{console.error(e);process.exitCode=1});
module.exports={main};
