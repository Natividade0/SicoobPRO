import {sqliteTable,text,integer,uniqueIndex,index} from 'drizzle-orm/sqlite-core';
export const accounts=sqliteTable('accounts',{
 id:text().primaryKey(),owner:text().notNull(),email:text().notNull(),salt:text().notNull(),verifier:text().notNull()
},t=>[uniqueIndex('email_owner').on(t.owner,t.email)]);
export const sessions=sqliteTable('sessions',{
 token:text().primaryKey(),account:text().notNull().references(()=>accounts.id),until:integer().notNull()
});
export const attempts=sqliteTable('attempts',{key:text().primaryKey(),n:integer().notNull(),until:integer().notNull()});
export const activities=sqliteTable('activities',{
 id:text().primaryKey(),account:text().notNull().references(()=>accounts.id),pa:integer().notNull(),title:text().notNull(),details:text().notNull(),day:text().notNull(),done:integer().notNull(),created:integer().notNull()
},t=>[index('tasks_pa').on(t.account,t.pa)]);
export const ink=sqliteTable('ink',{
 seq:integer().primaryKey({autoIncrement:true}),id:text().notNull(),account:text().notNull().references(()=>accounts.id),pa:integer().notNull(),data:text().notNull()
},t=>[uniqueIndex('ink_id').on(t.account,t.pa,t.id),index('ink_pa').on(t.account,t.pa,t.seq)]);
