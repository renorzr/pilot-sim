import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
export class ReviewStorage {
 constructor(file){
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  this.db=new DatabaseSync(file);this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  this.db.exec('CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, body TEXT NOT NULL, etag TEXT NOT NULL); CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, key TEXT NOT NULL, body TEXT NOT NULL, saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);');
  this.read=this.db.prepare('SELECT body,etag FROM records WHERE key=?');
 }
 async get(key){const row=this.read.get(key);return row?{httpEtag:row.etag,text:async()=>row.body}:null;}
 async put(key,body,options={}){
  this.db.exec('BEGIN IMMEDIATE');
  try{
   const current=this.read.get(key),condition=options.onlyIf;
   if((condition?.get('if-match')&&condition.get('if-match')!==current?.etag)||(condition?.get('if-none-match')==='*'&&current)){this.db.exec('ROLLBACK');return null;}
   const etag='"'+createHash('sha256').update(body).digest('hex')+'"';
   this.db.prepare('INSERT INTO records(key,body,etag) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body,etag=excluded.etag').run(key,body,etag);
   this.db.prepare('INSERT INTO history(key,body) VALUES(?,?)').run(key,body);
   this.db.exec('COMMIT');return{httpEtag:etag};
  }catch(error){this.db.exec('ROLLBACK');throw error;}
 }
 close(){this.db.close();}
}
