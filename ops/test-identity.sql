-- Run in a transaction containing the staged schema; rollback after assertions.
-- Locally set la_identity.test_admin_uid to the existing authorized test administrator UUID.
do $$
declare admin_uid uuid:=nullif(current_setting('la_identity.test_admin_uid',true),'')::uuid; s1 uuid; s2 uuid; issued jsonb; other jsonb; before_token text; new_token text; card_num text; r jsonb; denied boolean; eligible_count int;
begin
 if admin_uid is null then raise exception 'Set la_identity.test_admin_uid before testing';end if;
 select count(*) into eligible_count from auth.users u where u.id<>admin_uid and la_identity.eligible_student(u.id);
 if eligible_count<2 then raise exception 'Need two eligible students for isolation test';end if;
 select u.id into s1 from auth.users u where u.id<>admin_uid and la_identity.eligible_student(u.id) order by u.id limit 1;
 select u.id into s2 from auth.users u where u.id<>admin_uid and u.id<>s1 and la_identity.eligible_student(u.id) order by u.id limit 1;
 if has_function_privilege('anon','public.la_identity(text,jsonb)','execute') or has_table_privilege('authenticated','la_identity.cards','select') or has_table_privilege('anon','la_identity.cards','select') or has_table_privilege('authenticated','la_identity.audit_log','select') then raise exception 'Unexpected grants';end if;
 perform set_config('request.jwt.claim.sub',admin_uid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_uid,'aal','aal1','role','authenticated')::text,true);
 set local role authenticated;
 r:=public.la_identity('members','{}');if jsonb_array_length(r->'members')<3 then raise exception 'Member listing missing';end if;
 denied:=false;begin perform public.la_identity('issue',jsonb_build_object('uid',s1));exception when others then denied:=sqlerrm='Administrator MFA required';end;if not denied then raise exception 'AAL1 issue was not denied';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_uid,'aal','aal2','role','authenticated')::text,true);
 issued:=public.la_identity('issue',jsonb_build_object('uid',s1));other:=public.la_identity('issue',jsonb_build_object('uid',s2));
 if issued->'card'->>'status'<>'active' or issued->'card'->>'designation'<>'student' then raise exception 'Issue failed';end if;
 before_token:=issued->'card'->>'verification';card_num:=issued->'card'->>'number';
 r:=public.la_identity('verify',jsonb_build_object('token',before_token));if r->'card'->>'number'<>card_num then raise exception 'Admin verification failed';end if;
 r:=public.la_identity('view_member',jsonb_build_object('uid',s1));if r->'card'->>'number'<>card_num then raise exception 'Admin member view failed';end if;
 r:=public.la_identity('issue',jsonb_build_object('uid',admin_uid,'name','SPECIMEN TEST ONLY','designation','executive'));if r->'card'->>'designation'<>'executive' then raise exception 'Executive issue failed';end if;
 perform set_config('request.jwt.claim.sub',s1::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',s1,'aal','aal1','role','authenticated')::text,true);
 r:=public.la_identity('mine','{}');if r->'card'->>'number'<>card_num then raise exception 'Owner card wrong';end if;
 r:=public.la_identity('verify',jsonb_build_object('token',before_token));if r->'card'->>'status'<>'active' then raise exception 'Owner verify failed';end if;
 denied:=false;begin perform public.la_identity('verify',jsonb_build_object('token',other->'card'->>'verification'));exception when others then denied:=sqlerrm='Card unavailable';end;if not denied then raise exception 'Cross-student access not denied';end if;
 denied:=false;begin perform public.la_identity('view_member',jsonb_build_object('uid',s2));exception when others then denied:=sqlerrm='Administrator only';end;if not denied then raise exception 'Student member view not denied';end if;
 denied:=false;begin perform public.la_identity('members','{}');exception when others then denied:=sqlerrm='Administrator only';end;if not denied then raise exception 'Student list access not denied';end if;
 denied:=false;begin perform public.la_identity('revoke',jsonb_build_object('uid',s1));exception when others then denied:=sqlerrm='Administrator MFA required';end;if not denied then raise exception 'Student revoke not denied';end if;
 perform set_config('request.jwt.claim.sub',admin_uid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_uid,'aal','aal2','role','authenticated')::text,true);
 r:=public.la_identity('revoke',jsonb_build_object('uid',s1));if r->'card'->>'status'<>'revoked' then raise exception 'Revoke failed';end if;
 r:=public.la_identity('verify',jsonb_build_object('token',before_token));if r->'card'->>'status'<>'revoked' then raise exception 'Revoked QR verify failed';end if;
 r:=public.la_identity('renew',jsonb_build_object('uid',s1));new_token:=r->'card'->>'verification';if new_token=before_token or r->'card'->>'number'<>card_num then raise exception 'Renew token/identity wrong';end if;
 denied:=false;begin perform public.la_identity('verify',jsonb_build_object('token',before_token));exception when others then denied:=sqlerrm='Card unavailable';end;if not denied then raise exception 'Old QR not invalidated';end if;
 reset role;
 update la_identity.cards set issued_at=now()-interval '2 years',expires_at=now()-interval '1 day' where uid=s1;
 set local role authenticated;
 r:=public.la_identity('verify',jsonb_build_object('token',new_token));if r->'card'->>'status'<>'expired' then raise exception 'Expiry failed';end if;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claims','{}',true);
 set local role anon;
 denied:=false;begin perform public.la_identity('mine','{}');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Anonymous access not denied';end if;
 reset role;
end $$;
select 'PASS: admission, role isolation, MFA, own and cross-account QR, issue, revoke, renew, expiry, anonymous denial' as result;
