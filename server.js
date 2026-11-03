require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const XLSX = require('xlsx');
const pdf = require('pdf-parse');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');
const { parse } = require('csv-parse/sync');

const app = express();
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 }, fileFilter: (_, f, cb) => cb(null, /\.(csv|xlsx|xls|pdf)$/i.test(f.originalname)) });
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({limit:'1mb'}));
app.use(session({ store: new PgSession({ pool, createTableIfMissing: true }), secret: process.env.SESSION_SECRET || 'development-only-change-this', resave:false, saveUninitialized:false, cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*60*60*1000} }));
app.use(express.static(path.join(__dirname,'../public')));
const norm = s => String(s ?? '').normalize('NFKC').toLocaleLowerCase('en-IN').replace(/[.,()\-_/\\]/g,' ').replace(/\s+/g,' ').trim();
const clean = s => String(s ?? '').trim();
async function init(){ const sql=fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'); await pool.query(sql); }
function admin(req,res,next){ if(req.session?.admin) return next(); return res.status(401).json({error:'Administrator login required.'}); }
app.get('/api/search', async(req,res)=>{
 const q=clean(req.query.q); if(q.length<2) return res.json({results:[]});
 const n=norm(q); const digits=q.replace(/\D/g,'');
 try{
  const r=await pool.query(`SELECT id,division,serial_no,locality,pin_code,delivery_po,source_file,source_page,
   CASE WHEN LOWER(locality)=LOWER($1) THEN 0 WHEN LOWER(locality) LIKE LOWER($2) THEN 1 WHEN LOWER(delivery_po) LIKE LOWER($2) THEN 2 ELSE 3 END AS rank
   FROM sorting_records WHERE LOWER(locality) LIKE LOWER($2) OR LOWER(delivery_po) LIKE LOWER($2) OR LOWER(division) LIKE LOWER($2) OR ($3 <> '' AND pin_code LIKE $4) ORDER BY rank, locality LIMIT 100`,[q,`%${n}%`,digits,`%${digits}%`]);
  res.json({results:r.rows});
 }catch(e){res.status(500).json({error:'Search temporarily unavailable.'});}
});
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many login attempts. Please try again after 15 minutes.' } });
app.post('/api/admin/login',loginLimiter,async(req,res)=>{const {username,password}=req.body||{}; const expectedUser=process.env.ADMIN_USERNAME||'admin'; const expectedPass=process.env.ADMIN_PASSWORD; if(!expectedPass) return res.status(503).json({error:'Administrator password is not configured.'}); const supplied=Buffer.from(String(password||'')); const expected=Buffer.from(String(expectedPass)); const passwordOK=supplied.length===expected.length && crypto.timingSafeEqual(supplied,expected); if(username!==expectedUser || !passwordOK){return res.status(401).json({error:'Invalid username or password.'});} req.session.admin=true; res.json({ok:true});});
app.post('/api/admin/logout',admin,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/admin/me',(req,res)=>res.json({loggedIn:!!req.session?.admin}));
app.get('/api/admin/records',admin,async(req,res)=>{const r=await pool.query('SELECT * FROM sorting_records ORDER BY division, locality LIMIT 2000');res.json({records:r.rows});});
app.post('/api/admin/records',admin,async(req,res)=>{const x=req.body||{}; if(!clean(x.locality)||!clean(x.delivery_po)||!clean(x.division)||!clean(x.source_file)) return res.status(400).json({error:'Division, locality, Delivery PO and source file are required.'}); const r=await pool.query('INSERT INTO sorting_records(division,serial_no,locality,pin_code,delivery_po,source_file,source_page) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[x.division,x.serial_no||'',x.locality,x.pin_code||'',x.delivery_po,x.source_file,x.source_page||'']);res.json({record:r.rows[0]});});
app.put('/api/admin/records/:id',admin,async(req,res)=>{const x=req.body||{};const r=await pool.query('UPDATE sorting_records SET division=$1,serial_no=$2,locality=$3,pin_code=$4,delivery_po=$5,source_file=$6,source_page=$7,updated_at=NOW() WHERE id=$8 RETURNING *',[x.division,x.serial_no||'',x.locality,x.pin_code||'',x.delivery_po,x.source_file,x.source_page||'',req.params.id]);if(!r.rowCount)return res.sendStatus(404);res.json({record:r.rows[0]});});
app.delete('/api/admin/records/:id',admin,async(req,res)=>{await pool.query('DELETE FROM sorting_records WHERE id=$1',[req.params.id]);res.json({ok:true});});
app.get('/api/admin/history',admin,async(req,res)=>{const r=await pool.query('SELECT * FROM import_history ORDER BY imported_at DESC LIMIT 100');res.json({history:r.rows});});
function mapRow(row,headers){const get=(...names)=>{for(const n of names){const k=headers.find(h=>norm(h)===norm(n));if(k!==undefined)return row[k];}return '';};return {division:clean(get('Division/Sorting List','Division')),serial_no:clean(get('Serial No.','Serial No')),locality:clean(get('Sorting Abstract of Contents','Locality','Village','Area')),pin_code:clean(get('PIN Code','Pincode','PIN')),delivery_po:clean(get('Name of Post Office (as printed)','Delivery PO','Post Office')),source_file:clean(get('Source PDF','Source File','Source Document')) || '',source_page:clean(get('PDF Page','Page'))};}
app.post('/api/admin/import/preview',admin,upload.single('file'),async(req,res)=>{try{if(!req.file)return res.status(400).json({error:'Select a file.'});let rows=[];const ext=path.extname(req.file.originalname).toLowerCase();if(ext==='.csv')rows=parse(req.file.buffer.toString('utf8'),{columns:true,skip_empty_lines:true,trim:true});else if(ext==='.xlsx'||ext==='.xls'){const wb=XLSX.read(req.file.buffer,{type:'buffer'});const sh=wb.Sheets[wb.SheetNames[0]];rows=XLSX.utils.sheet_to_json(sh,{defval:''});}else{const data=await pdf(req.file.buffer);return res.json({filename:req.file.originalname,manualReviewRequired:true,extractedText:data.text.slice(0,30000),message:'PDF text extracted for review. Convert/verify rows in the review stage before import; no automatic PO assignment is performed.'});}
const headers=Object.keys(rows[0]||{});const mapped=rows.map(x=>mapRow(x,headers)).filter(x=>x.locality&&x.delivery_po);req.session.pendingImport={filename:req.file.originalname,rows:mapped};res.json({filename:req.file.originalname,total:rows.length,valid:mapped.length,invalid:rows.length-mapped.length,records:mapped.slice(0,300),truncated:mapped.length>300});}catch(e){res.status(400).json({error:'Could not read this file. Check its format and column headings.'});}});
app.post('/api/admin/import/commit',admin,async(req,res)=>{const p=req.session.pendingImport;if(!p)return res.status(400).json({error:'No reviewed import is waiting.'});const client=await pool.connect();let count=0,skipped=0;try{await client.query('BEGIN');for(const x of p.rows){const exists=await client.query('SELECT id FROM sorting_records WHERE LOWER(division)=LOWER($1) AND LOWER(locality)=LOWER($2) AND pin_code=$3 AND LOWER(delivery_po)=LOWER($4) AND source_file=$5 LIMIT 1',[x.division,x.locality,x.pin_code,x.delivery_po,x.source_file || p.filename]);if(exists.rowCount){skipped++;continue;}await client.query('INSERT INTO sorting_records(division,serial_no,locality,pin_code,delivery_po,source_file,source_page) VALUES($1,$2,$3,$4,$5,$6,$7)',[x.division,x.serial_no,x.locality,x.pin_code,x.delivery_po,x.source_file || p.filename,x.source_page]);count++;}await client.query('INSERT INTO import_history(filename,imported_count,skipped_count) VALUES($1,$2,$3)',[p.filename,count,skipped]);await client.query('COMMIT');delete req.session.pendingImport;res.json({imported:count,skipped});}catch(e){await client.query('ROLLBACK');res.status(500).json({error:'Import failed; no partial changes were saved.'});}finally{client.release();}});
app.get('/health',(_,res)=>res.json({ok:true}));
const port=process.env.PORT||3000;
init().then(()=>app.listen(port,()=>console.log(`Article Sorting Assistant listening on ${port}`))).catch(e=>{console.error('Database initialization failed',e);process.exit(1)});
