// Shared CSV and clipboard serialization with spreadsheet formula protection.
(function(G){
const LEAD=/^[\u0000-\u0020\u007F-\u00A0\u1680\u180E\u2000-\u200F\u2028-\u202F\u205F-\u206F\u3000\uFEFF]+/;
const NUM=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const DIM=/^[+-]?\d+'\s*(?:-\s*)?(?:\d+(?:\.\d+)?)?(?:\s+\d+\s*\/\s*\d+)?\s*"?$/;
const INCH=/^[+-]?(?:\d+(?:\.\d+)?(?:\s+\d+\s*\/\s*\d+)?|\d+\s*\/\s*\d+)\s*"$/;
const trusted=v=>typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&(NUM.test(v)||DIM.test(v)||INCH.test(v));
const formulaLike=s=>/^[=+\-@]/.test(String(s).replace(LEAD,''));
function safeText(v){
 if(v==null)return'';
 if(typeof v==='number')return Number.isFinite(v)?String(v):'';
 if(typeof v==='boolean')return v?'true':'false';
 const s=String(v);
 if(trusted(v))return s;
 return formulaLike(s)?"'"+s:s;
}
const csvCell=v=>'"'+safeText(v).replace(/"/g,'""')+'"';
const tsvCell=v=>{const s=safeText(v);return /["\t\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const toCSV=(rows,opt={})=>(opt.bom===false?'':'\ufeff')+rows.map(r=>r.map(csvCell).join(',')).join(opt.eol??'\r\n');
const toTSV=(rows,opt={})=>rows.map(r=>r.map(tsvCell).join('\t')).join(opt.eol??'\n');
G.PlanExport={safeText,safeCell:safeText,formulaLike,trusted,csvCell,tsvCell,toCSV,toTSV,csv:toCSV,tsv:toTSV};
})(typeof window!=='undefined'?window:globalThis);
