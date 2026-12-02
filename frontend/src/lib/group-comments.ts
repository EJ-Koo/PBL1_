import {socialRequest} from './group-social-api';
export type DiaryComment={id:string;author_id:string|null;nickname:string;avatar_url?:string|null;body:string;created_at:string};
export type CommentPage={items:DiaryComment[];has_more:boolean};
const path=(group:string,diary:string)=>`/groups/${encodeURIComponent(group)}/diaries/${encodeURIComponent(diary)}/comments`;
export const listDiaryComments=(token:string,group:string,diary:string,before?:string)=>socialRequest<CommentPage>(token,path(group,diary)+(before?`?before=${encodeURIComponent(before)}`:''));
export const sendDiaryComment=(token:string,group:string,diary:string,body:string,client_id:string)=>socialRequest<DiaryComment>(token,path(group,diary),'POST',{body,client_id});
export const deleteDiaryComment=(token:string,group:string,diary:string,id:string)=>socialRequest<{id:string}>(token,path(group,diary)+'/'+encodeURIComponent(id),'DELETE');
export function mergeComments(old:DiaryComment[],incoming:DiaryComment[]){
 const rows=new Map(old.map(row=>[row.id,row]));incoming.forEach(row=>rows.set(row.id,row));
 return [...rows.values()].sort((a,b)=>a.id.length-b.id.length||a.id.localeCompare(b.id));
}
