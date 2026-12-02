import {socialRequest} from './group-social-api';
export type PokeResult={id:string;queued:boolean;cooldown_seconds:number};
export function sendGroupPoke(token:string,group:string,member:string,client_id:string){
 return socialRequest<PokeResult>(token,`/groups/${encodeURIComponent(group)}/members/${encodeURIComponent(member)}/poke`,'POST',{client_id});
}
