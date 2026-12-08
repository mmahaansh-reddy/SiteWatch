#!/bin/bash
# Role-by-role checks of RLS + triggers. Needs a Postgres with 00_supabase_stub.sql and the migration applied.
# Usage: PGHOST=/tmp PGPORT=5433 ./supabase/tests/rls_tests.sh
P="psql -h /tmp -p 5433 -U postgres -d sw -tA -q"
PM=11111111-1111-1111-1111-111111111111; AD=22222222-2222-2222-2222-222222222222
SE=33333333-3333-3333-3333-333333333333; CO=44444444-4444-4444-4444-444444444444
PR=aaaaaaaa-0000-0000-0000-000000000001; PR2=aaaaaaaa-0000-0000-0000-000000000002
V1=bbbbbbbb-0000-0000-0000-000000000001; V3=99999999-0000-0000-0000-000000000003; V2=bbbbbbbb-0000-0000-0000-000000000002
pass=0; fail=0
as() { local who=$1; shift; $P -c "begin; set local role authenticated; set local request.jwt.claim.sub='$who'; set local request.jwt.claim.role='authenticated'; $*; commit;" 2>&1; }
ok()   { if [[ "$2" == "$3" ]]; then echo "PASS  $1"; pass=$((pass+1)); else echo "FAIL  $1 → got [$2] want [$3]"; fail=$((fail+1)); fi; }
deny() { if [[ "$2" == *"ERROR"* ]]; then echo "PASS  $1  ($(echo "$2" | grep -o 'ERROR:.*' | head -1 | cut -c1-80))"; pass=$((pass+1)); else echo "FAIL  $1 → was allowed: [$2]"; fail=$((fail+1)); fi; }

# ---------- seed as superuser (like the service role) ----------
$P <<SQL
insert into auth.users (id,email,raw_user_meta_data) values
 ('$PM','pm@fx.in','{"full_name":"Founder Office"}'),('$AD','admin@fx.in','{"full_name":"Admin"}'),
 ('$SE','se@fx.in','{"full_name":"Site Engineer"}'),('$CO','smc@fx.in','{"full_name":"SMC Contractor"}');
insert into projects (id,code,name,baseline_start,baseline_end) values
 ('$PR','FX-VNP','Foxsense Commercial Building','2026-06-21','2027-09-30'),('$PR2','OTHER','Other site','2027-01-01','2027-12-31');
insert into vendors (id,project_id,name,trade) values ('$V1','$PR','Shree Mahalakshmi and Co.','rcc'),('$V2','$PR','Aqua Line Plumbing','plumbing'),
 ('$V3','$PR2','Shree Mahalakshmi and Co.','rcc');
insert into project_members values ('$PR','$PM','pm',null),('$PR','$AD','admin',null),('$PR','$SE','site_engineer',null),('$PR','$CO','contractor','$V1');
insert into phases (id,project_id,name,kind) values ('cccccccc-0000-0000-0000-000000000001','$PR','Stilt Floor','floor');
insert into activities (id,project_id,phase_id,name,trade,planned_start,planned_end,vendor_id,engineer_id) values
 ('dddddddd-0000-0000-0000-000000000001','$PR','cccccccc-0000-0000-0000-000000000001','Column RCC','rcc','2026-11-01','2026-11-20','$V1','$SE'),
 ('dddddddd-0000-0000-0000-000000000002','$PR','cccccccc-0000-0000-0000-000000000001','Plumbing conduits','plumbing','2026-11-10','2026-11-30','$V2',null);
insert into work_orders (id,project_id,vendor_id,number,title,contract_value_paise) values
 ('eeeeeeee-0000-0000-0000-000000000001','$PR','$V1','WO-1','Civil works',4200000000),('eeeeeeee-0000-0000-0000-000000000002','$PR','$V2','WO-2','Plumbing',380000000);
insert into payment_milestones (project_id,work_order_id,label,amount_paise,trigger_activity_id) values
 ('$PR','eeeeeeee-0000-0000-0000-000000000001','40% on stilt columns',1680000000,'dddddddd-0000-0000-0000-000000000001');
insert into boq_items (id,project_id,code,description,trade,unit,baseline_qty,baseline_rate_paise,current_qty,current_rate_paise,activity_id) values
 ('ffffffff-0000-0000-0000-000000000001','$PR','B-1','RCC M25','rcc','m3',100,850000,100,850000,'dddddddd-0000-0000-0000-000000000001');
insert into materials (id,name,unit,category) values ('99999999-0000-0000-0000-000000000001','OPC 53 cement','bag','cement');
insert into project_materials values ('$PR','99999999-0000-0000-0000-000000000001',200);
insert into equipment (project_id,name,equipment_type,ownership,rate_paise,rate_unit) values ('$PR','JCB 3DX','excavator','rented',350000,'day');
insert into warranty_items (id,project_id,vendor_id,title,raised_by) values ('77777777-0000-0000-0000-000000000001','$PR','$V1','Slab crack, 1st floor','$SE');
insert into documents (id,project_id,category,title) values ('66666666-0000-0000-0000-000000000001','$PR','permit','Fire NOC');
SQL
echo "== Profiles auto-created from sign-ups"
ok "4 profiles created by auth trigger" "$($P -c "select count(*) from profiles")" "4"

echo "== Seeing data (PRD §6 scopes)"
ok "PM sees all activities"            "$(as $PM 'select count(*) from activities')" "2"
ok "Site Engineer sees only assigned"   "$(as $SE "select string_agg(name,'|') from activities")" "Column RCC"
ok "Contractor sees only own vendor"    "$(as $CO "select string_agg(name,'|') from activities")" "Column RCC"
ok "Contractor can't see equipment"     "$(as $CO 'select count(*) from equipment')" "0"
ok "SE can see equipment register"      "$(as $SE 'select count(*) from equipment')" "1"
ok "Contractor sees only own vendor"    "$(as $CO "select string_agg(name,'|') from vendors")" "Shree Mahalakshmi and Co."
ok "Contractor sees own payment milestones" "$(as $CO 'select count(*) from payment_milestones')" "1"
ok "SE can't see payment milestones"    "$(as $SE 'select count(*) from payment_milestones')" "0"
ok "Nobody sees another project"        "$(as $PM "select count(*) from projects where id='$PR2'")" "0"

echo "== Updating progress (FR-1.4)"
ok "SE updates own activity progress"   "$(as $SE "update activities set progress=60 where id='dddddddd-0000-0000-0000-000000000001' returning status")" "in_progress"
deny "SE can't change planned dates"    "$(as $SE "update activities set planned_end='2027-01-01' where id='dddddddd-0000-0000-0000-000000000001'")"
ok "SE can't touch others' activities"  "$(as $SE "with u as (update activities set progress=10 where id='dddddddd-0000-0000-0000-000000000002' returning 1) select count(*) from u")" "0"
deny "Even PM can't edit baseline"      "$(as $PM "update activities set baseline_end='2027-01-01' where id='dddddddd-0000-0000-0000-000000000001'")"
ok "PM can re-plan (current) dates"     "$(as $PM "update activities set planned_end='2026-11-25' where id='dddddddd-0000-0000-0000-000000000001' returning baseline_end")" "2026-11-20"

echo "== Completion → payment milestone auto-Due (FR-14.2)"
ok "100% marks completed + actual end"  "$(as $SE "update activities set progress=100 where id='dddddddd-0000-0000-0000-000000000001' returning status||','||(actual_end is not null)")" "completed,true"
ok "Milestone flipped to due"           "$($P -c "select status from payment_milestones")" "due"
ok "PM notified"                        "$($P -c "select count(*) from notifications where user_id='$PM' and kind='payment_due'")" "1"
echo "== Permits & documents"
D1=d0c00000-0000-0000-0000-000000000001; D2=d0c00000-0000-0000-0000-000000000002; D3=d0c00000-0000-0000-0000-000000000003
ok "PM adds documents"                     "$(as $PM "insert into documents (id,project_id,vendor_id,category,title) values ('$D1','$PR','$V1','license','Labour licence'),('$D2','$PR','$V2','insurance','Plumber insurance'),('$D3','$PR',null,'drawing','GF plan') returning 1" | grep -c '^ *1$')" "3"
$P -c "insert into storage.objects (bucket_id,name) values ('project-files','$PR/documents/$D1/v1.pdf'),('project-files','$PR/documents/$D2/v1.pdf'),('project-files','$PR/documents/$D3/v1.pdf'),('project-files','$PR/documents/$D3/v2.pdf')" >/dev/null
ok "Versions auto-number"                  "$(as $PM "insert into document_versions (project_id,document_id,storage_path,file_name,uploaded_by) values ('$PR','$D3','$PR/documents/$D3/v1.pdf','a.pdf','$PM'),('$PR','$D3','$PR/documents/$D3/v2.pdf','b.pdf','$PM'),('$PR','$D1','$PR/documents/$D1/v1.pdf','l.pdf','$PM'),('$PR','$D2','$PR/documents/$D2/v1.pdf','i.pdf','$PM') returning version" | tr -d ' ' | grep -E '^[0-9]+$' | tr '\n' ',')" "1,2,1,1,"
ok "Re-upload bumps current version"       "$($P -c "select current_version from documents where id='$D3'")" "2"
ok "SE sees every document"                "$(as $SE "select count(*) from documents")" "4"
ok "Contractor sees only own vendor's doc" "$(as $CO "select string_agg(title, ',') from documents")" "Labour licence"
ok "Contractor opens own document file"    "$(as $CO "select count(*) from storage.objects where name like '$PR/documents/%'")" "1"
ok "SE opens all document files"           "$(as $SE "select count(*) from storage.objects where name like '$PR/documents/%'")" "4"
deny "SE can't upload into documents"      "$(as $SE "insert into storage.objects (bucket_id,name) values ('project-files','$PR/documents/x/y.pdf')")"
ok "SE still uploads other files"          "$(as $SE "insert into storage.objects (bucket_id,name) values ('project-files','$PR/activity/z/p.jpg') returning 1" | grep -c '^ *1$')" "1"
deny "Contractor can't add documents"      "$(as $CO "insert into documents (project_id,vendor_id,category,title) values ('$PR','$V1','other','x')")"
ok "PM adds permits"                       "$(as $PM "insert into permits (project_id,permit_type,issuing_authority,applied_on,approved_on,valid_until,status,reminder_days) values
   ('$PR','Fire NOC','Fire Dept','2026-01-01','2026-02-01',(now() at time zone 'Asia/Kolkata')::date + 10,'approved',null),
   ('$PR','Lift licence','Electrical Insp.','2025-01-01','2025-02-01',(now() at time zone 'Asia/Kolkata')::date - 2,'approved',15),
   ('$PR','Building permission','BBMP','2025-01-01','2025-03-01',(now() at time zone 'Asia/Kolkata')::date + 400,'approved',null) returning 1" | grep -c '^ *1$')" "3"
deny "Validity before approval blocked"    "$(as $PM "insert into permits (project_id,permit_type,issuing_authority,approved_on,valid_until) values ('$PR','x','y','2026-05-01','2026-04-01')")"
ok "SE reads permits"                      "$(as $SE "select count(*) from permits")" "3"
ok "Contractor can't read permits"         "$(as $CO "select count(*) from permits")" "0"
ok "Daily reminder job runs"               "$($P -c "select app.permit_reminders()")" "2"
ok "Past-validity permit marked expired"   "$($P -c "select status from permits where permit_type='Lift licence'")" "expired"
ok "PM + Admin reminded (2 permits each)"  "$($P -c "select count(*) from notifications where kind='permit_expiry'")" "4"
ok "Reminders aren't repeated"             "$($P -c "select app.permit_reminders(); select count(*) from notifications where kind='permit_expiry'" | tail -1)" "4"
deny "Users can't run the job directly"    "$(as $PM "select app.permit_reminders()")"

echo "== Advance milestones"
ok "Advance (no trigger) is due at once"     "$(as $PM "insert into payment_milestones (project_id,work_order_id,label,amount_paise) values ('$PR','eeeeeeee-0000-0000-0000-000000000002','Advance 10%',38000000) returning status")" "due"
deny "Can't link both a phase and an activity" "$(as $PM "insert into payment_milestones (project_id,work_order_id,label,amount_paise,trigger_phase_id,trigger_activity_id) values ('$PR','eeeeeeee-0000-0000-0000-000000000002','x',1,'cccccccc-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000002')")"
ok "Advance approved without a reason"      "$(as $PM "update payment_milestones set status='approved' where label='Advance 10%' returning status")" "approved"
ok "Advance paid"                           "$(as $PM "insert into payments (project_id,vendor_id,milestone_id,amount_paise,paid_on) select '$PR','$V2',id,38000000,current_date - 1 from payment_milestones where label='Advance 10%' returning 1")" "1"
$P -c "delete from payments where milestone_id in (select id from payment_milestones where label='Advance 10%'); delete from payment_milestones where label='Advance 10%'" >/dev/null
echo "== Reopening a finished activity"
ok "PM finishes activity"                   "$(as $PM "update activities set progress=100 where id='dddddddd-0000-0000-0000-000000000002' returning status")" "completed"
ok "Lowering % reopens (end cleared)"       "$(as $PM "update activities set progress=30 where id='dddddddd-0000-0000-0000-000000000002' returning status||','||progress::int||','||(actual_end is null)")" "in_progress,30,true"
deny "Future actual end blocked"            "$(as $PM "update activities set actual_end=(now() at time zone 'Asia/Kolkata')::date+3 where id='dddddddd-0000-0000-0000-000000000002'")"
ok "Back to 0% with no start = not started" "$(as $PM "update activities set progress=0, actual_start=null, status='completed' where id='dddddddd-0000-0000-0000-000000000002' returning status")" "not_started"

echo "== Indents & approvals (FR-3.2, 3.3)"
ok "SE raises indent on own activity"   "$(as $SE "insert into material_indents (id,project_id,activity_id,material_id,qty,required_by) values ('55555555-0000-0000-0000-000000000001','$PR','dddddddd-0000-0000-0000-000000000001','99999999-0000-0000-0000-000000000001',150,'2026-12-05') returning status")" "submitted"
deny "SE can't indent on others' activity" "$(as $SE "insert into material_indents (project_id,activity_id,material_id,qty,required_by) values ('$PR','dddddddd-0000-0000-0000-000000000002','99999999-0000-0000-0000-000000000001',1,'2026-12-05')")"
deny "Admin can't approve (PM only)"    "$(as $AD "update material_indents set status='approved' where id='55555555-0000-0000-0000-000000000001'")"
ok "PM approves; decider stamped"       "$(as $PM "update material_indents set status='approved' where id='55555555-0000-0000-0000-000000000001' returning (decided_by='$PM')::text")" "true"
ok "SE logs receipt; stock = 150"       "$(as $SE "insert into material_movements (project_id,material_id,type,qty,indent_id,supplier) values ('$PR','99999999-0000-0000-0000-000000000001','receipt',150,'55555555-0000-0000-0000-000000000001','Ultratech dealer')" ; $P -c "select on_hand||','||is_low from material_stock")" "150.000,true"

echo "== Invoices (FR-2.3)"
ok "Contractor submits own invoice"     "$(as $CO "insert into invoices (project_id,vendor_id,work_order_id,invoice_number,invoice_date,amount_paise) values ('$PR','$V1','eeeeeeee-0000-0000-0000-000000000001','SMC/101','2026-11-28',50000000) returning status")" "submitted"
deny "Contractor can't bill other vendor" "$(as $CO "insert into invoices (project_id,vendor_id,work_order_id,invoice_number,invoice_date,amount_paise) values ('$PR','$V2','eeeeeeee-0000-0000-0000-000000000002','X/1','2026-11-28',100)")"
deny "Contractor can't self-approve"    "$(as $CO "insert into invoices (project_id,vendor_id,work_order_id,invoice_number,invoice_date,amount_paise,status) values ('$PR','$V1','eeeeeeee-0000-0000-0000-000000000001','SMC/102','2026-11-28',100,'approved')")"

echo "== Warranty (FR-15.2)"
ok "Contractor acknowledges own item"   "$(as $CO "update warranty_items set status='acknowledged', vendor_response='Team visiting Monday' returning (acknowledged_at is not null)::text")" "true"
deny "Contractor can't change the title" "$(as $CO "update warranty_items set title='Nothing wrong'")"

echo "== Documents, audit, storage"
ok "Re-uploads auto-version (FR-13.4)"  "$(as $PM "insert into document_versions (project_id,document_id,storage_path,file_name) values ('$PR','66666666-0000-0000-0000-000000000001','$PR/doc/a.pdf','noc.pdf'),('$PR','66666666-0000-0000-0000-000000000001','$PR/doc/b.pdf','noc-v2.pdf')"; $P -c "select current_version from documents where id='66666666-0000-0000-0000-000000000001'")" "2"
ok "Audit captured SE progress change"  "$($P -c "select array_to_string(array(select unnest(changed_fields) order by 1),',') from audit_log where table_name='activities' and actor_id='$SE' order by id limit 1")" "actual_start,progress,status"
deny "Nobody can edit the audit log"    "$(as $PM "delete from audit_log")"
ok "Member uploads to own project path" "$(as $SE "insert into storage.objects (bucket_id,name) values ('project-files','$PR/activity/p1.jpg') returning 1")" "1"
deny "Upload to another project blocked" "$(as $SE "insert into storage.objects (bucket_id,name) values ('project-files','$PR2/activity/p1.jpg')")"
deny "Anonymous can read nothing"       "$($P -c "begin; set local role anon; select count(*) from activities; commit;" 2>&1)"

echo "== Site diary (FR-10.x)"
ok "SE submits today's diary"           "$(as $SE "insert into site_diary_entries (id,project_id,entry_date,weather,work_summary,equipment_on_site,status) values ('77777777-0000-0000-0000-000000000001','$PR',(now() at time zone 'Asia/Kolkata')::date,'sunny','Columns cast','JCB, mixer','submitted') returning (submitted_at is not null)::text")" "true"
ok "SE logs labour on own entry"         "$(as $SE "insert into diary_labour (project_id,diary_id,trade,headcount) values ('$PR','77777777-0000-0000-0000-000000000001','rcc',14) returning headcount")" "14"
deny "Second entry for same day blocked" "$(as $PM "insert into site_diary_entries (project_id,entry_date,weather) values ('$PR',(now() at time zone 'Asia/Kolkata')::date,'rain')")"
deny "Future-dated diary blocked"        "$(as $SE "insert into site_diary_entries (project_id,entry_date,weather) values ('$PR',current_date+5,'sunny')")"
deny "Submitted can't go back to draft"  "$(as $SE "update site_diary_entries set status='draft' where id='77777777-0000-0000-0000-000000000001'")"
deny "Contractor can't write diary"      "$(as $CO "insert into site_diary_entries (project_id,entry_date,weather) values ('$PR','2026-11-01','sunny')")"
ok "Contractor reads diary"              "$(as $CO "select count(*) from site_diary_entries")" "1"
# diary photos: the entry's author (and PM/Admin) can remove them, also after submission
$P -c "insert into attachments (id,project_id,entity_type,entity_id,storage_path,uploaded_by) values
 ('55555555-0000-0000-0000-000000000001','$PR','diary','77777777-0000-0000-0000-000000000001','$PR/diary/77777777-0000-0000-0000-000000000001/a.jpg','$SE'),
 ('55555555-0000-0000-0000-000000000002','$PR','diary','77777777-0000-0000-0000-000000000001','$PR/diary/77777777-0000-0000-0000-000000000001/b.jpg','$SE');
 insert into storage.objects (bucket_id,name) values ('project-files','$PR/diary/77777777-0000-0000-0000-000000000001/a.jpg'),('project-files','$PR/diary/77777777-0000-0000-0000-000000000001/b.jpg');" >/dev/null
ok "Contractor can't delete a diary photo"   "$(as $CO "with d as (delete from attachments where id='55555555-0000-0000-0000-000000000001' returning 1) select count(*) from d")" "0"
ok "Contractor can't delete the photo file"  "$(as $CO "with d as (delete from storage.objects where name='$PR/diary/77777777-0000-0000-0000-000000000001/a.jpg' returning 1) select count(*) from d")" "0"
ok "Author SE deletes photo on submitted entry" "$(as $SE "with d as (delete from attachments where id='55555555-0000-0000-0000-000000000001' returning 1) select count(*) from d")" "1"
ok "Author SE deletes the photo file"        "$(as $SE "with d as (delete from storage.objects where name='$PR/diary/77777777-0000-0000-0000-000000000001/a.jpg' returning 1) select count(*) from d")" "1"
ok "SE can't delete other storage files"     "$(as $SE "with d as (delete from storage.objects where name like '$PR/activity/%' returning 1) select count(*) from d")" "0"
ok "PM deletes a diary photo"                "$(as $PM "with d as (delete from attachments where id='55555555-0000-0000-0000-000000000002' returning 1) select count(*) from d")" "1"
# deleting drafts
$P -c "insert into site_diary_entries (id,project_id,entry_date,weather,status,author_id) values ('77777777-0000-0000-0000-000000000002','$PR','2026-11-02','sunny','draft','$SE');
 insert into diary_labour (project_id,diary_id,trade,headcount) values ('$PR','77777777-0000-0000-0000-000000000002','rcc',5);
 insert into attachments (project_id,entity_type,entity_id,storage_path,uploaded_by) values ('$PR','diary','77777777-0000-0000-0000-000000000002','$PR/diary/77777777-0000-0000-0000-000000000002/c.jpg','$SE');" >/dev/null
deny "Can't delete a submitted diary"        "$(as $SE "select delete_diary_draft('77777777-0000-0000-0000-000000000001')")"
deny "Contractor can't delete a draft"       "$(as $CO "select delete_diary_draft('77777777-0000-0000-0000-000000000002')")"
ok "Author deletes draft; photo path returned" "$(as $SE "select array_length(delete_diary_draft('77777777-0000-0000-0000-000000000002'),1)")" "1"
ok "Draft, labour and photo rows gone"       "$($P -c "select (select count(*) from site_diary_entries where id='77777777-0000-0000-0000-000000000002')+(select count(*) from diary_labour where diary_id='77777777-0000-0000-0000-000000000002')+(select count(*) from attachments where entity_id='77777777-0000-0000-0000-000000000002')")" "0"

echo "== Change orders (FR-12.x)"
ok "Numbering starts at CO-001"          "$(as $PM "select next_change_order_number('$PR')")" "CO-001"
ok "Contractor requests own CO"          "$(as $CO "insert into change_orders (project_id,number,title,kind,reason,vendor_id,status,cost_impact_paise,schedule_impact_days) values ('$PR','CO-001','Extra column','addition','Client request','$V1','submitted',5000000,3) returning (submitted_at is not null)::text")" "true"
deny "SE has no change-order access"     "$(as $SE "insert into change_orders (project_id,number,title,kind,reason) values ('$PR','CO-009','x','addition','y')")"
ok "SE sees no change orders"            "$(as $SE "select count(*) from change_orders")" "0"
ok "PM drafts CO with schedule + BOQ lines" "$(as $PM "insert into change_orders (id,project_id,number,title,kind,reason,activity_id,cost_impact_paise,schedule_impact_days) values ('88888888-0000-0000-0000-000000000001','$PR','CO-002','Extra plumbing','addition','Design change','dddddddd-0000-0000-0000-000000000002',250000,4); insert into change_order_schedule_lines (project_id,change_order_id,activity_id,start_shift_days,end_shift_days) values ('$PR','88888888-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000002',0,4); insert into change_order_boq_lines (project_id,change_order_id,description,qty_delta,rate_paise) values ('$PR','88888888-0000-0000-0000-000000000001','Extra CPVC line',10,25000); select 'ok'")" "ok"
deny "Can't implement before approval"    "$(as $PM "select implement_change_order('88888888-0000-0000-0000-000000000001')")"
deny "Can't jump straight to implemented" "$(as $PM "update change_orders set status='implemented' where id='88888888-0000-0000-0000-000000000001'")"
deny "Admin can't approve CO"            "$(as $AD "update change_orders set status='approved' where id='88888888-0000-0000-0000-000000000001'")"
ok "PM approves CO"                      "$(as $PM "update change_orders set status='approved' where id='88888888-0000-0000-0000-000000000001' returning status")" "approved"
deny "Approved CO can't be edited"       "$(as $PM "update change_orders set cost_impact_paise=1 where id='88888888-0000-0000-0000-000000000001'")"
deny "Approved CO lines are frozen"      "$(as $PM "delete from change_order_boq_lines")"
deny "Admin can't implement"             "$(as $AD "select implement_change_order('88888888-0000-0000-0000-000000000001')")"
ok "PM implements; plan shifts, baseline kept" "$(as $PM "select implement_change_order('88888888-0000-0000-0000-000000000001')" >/dev/null; $P -c "select planned_end||','||baseline_end||','||(select status from change_orders where id='88888888-0000-0000-0000-000000000001') from activities where id='dddddddd-0000-0000-0000-000000000002'")" "2026-12-04,2026-11-30,implemented"
ok "New BOQ item with zero baseline"     "$($P -c "select code||','||baseline_qty::int||','||current_qty::int from boq_items where code like 'CO-002%'")" "CO-002-1,0,10"
deny "Implemented CO is final"           "$(as $PM "update change_orders set status='approved' where id='88888888-0000-0000-0000-000000000001'")"
ok "Next number is CO-003"               "$(as $PM "select next_change_order_number('$PR')")" "CO-003"

echo "== Budget & invoices (FR-2.3–2.5)"
ok "SE submits invoice against BOQ line" "$(as $SE "insert into invoices (id,project_id,vendor_id,boq_item_id,invoice_number,invoice_date,amount_paise,tax_paise) values ('12121212-0000-0000-0000-000000000001','$PR','$V1','ffffffff-0000-0000-0000-000000000001','SMC/201','2026-11-29',79000000,14220000) returning status")" "submitted"
deny "Future-dated invoice blocked"       "$(as $SE "insert into invoices (project_id,vendor_id,boq_item_id,invoice_number,invoice_date,amount_paise) values ('$PR','$V1','ffffffff-0000-0000-0000-000000000001','SMC/9','2030-01-01',100)")"
deny "Can't mark invoice paid by hand"    "$(as $PM "update invoices set status='paid' where id='12121212-0000-0000-0000-000000000001'")"
deny "Can't pay a submitted invoice"      "$(as $PM "insert into payments (project_id,vendor_id,invoice_id,amount_paise,paid_on) values ('$PR','$V1','12121212-0000-0000-0000-000000000001',100,'2026-11-29')")"
ok "PM approves invoice"                  "$(as $PM "update invoices set status='approved' where id='12121212-0000-0000-0000-000000000001' returning status")" "approved"
ok "Threshold alert raised (≥90% used)"   "$($P -c "select count(*) from notifications where kind='budget_threshold'")" "1"
ok "boq_actuals shows 92.9% utilised"     "$(as $PM "select utilised_pct from boq_actuals where boq_item_id='ffffffff-0000-0000-0000-000000000001'")" "92.9"
deny "Approved invoice can't be edited"   "$(as $PM "update invoices set amount_paise=1 where id='12121212-0000-0000-0000-000000000001'")"
ok "Part payment → partially paid"        "$(as $AD "insert into payments (project_id,vendor_id,invoice_id,amount_paise,paid_on,mode) values ('$PR','$V1','12121212-0000-0000-0000-000000000001',50000000,'2026-11-29','NEFT')" >/dev/null; $P -c "select status from invoices where id='12121212-0000-0000-0000-000000000001'")" "partially_paid"
deny "Overpayment blocked"                "$(as $PM "insert into payments (project_id,vendor_id,invoice_id,amount_paise,paid_on) values ('$PR','$V1','12121212-0000-0000-0000-000000000001',50000000,'2026-11-29')")"
ok "Balance paid → paid"                  "$(as $PM "insert into payments (project_id,vendor_id,invoice_id,amount_paise,paid_on) values ('$PR','$V1','12121212-0000-0000-0000-000000000001',43220000,'2026-11-29')" >/dev/null; $P -c "select status from invoices where id='12121212-0000-0000-0000-000000000001'")" "paid"
ok "Vendor balance: invoiced = paid"      "$(as $PM "select (invoiced_paise - paid_paise)::text from vendor_balances where vendor_id='$V1' and project_id='$PR'")" "50000000"

echo "== Payment schedule (FR-14.x)"
ok "Milestone on a done trigger starts due" "$(as $PM "insert into payment_milestones (id,project_id,work_order_id,label,amount_paise,trigger_activity_id) values ('13131313-0000-0000-0000-000000000001','$PR','eeeeeeee-0000-0000-0000-000000000001','10% on columns (2nd)',420000000,'dddddddd-0000-0000-0000-000000000001') returning status")" "due"
ok "Milestone on open trigger is not due"  "$(as $PM "insert into payment_milestones (id,project_id,work_order_id,label,amount_paise,trigger_activity_id) values ('13131313-0000-0000-0000-000000000002','$PR','eeeeeeee-0000-0000-0000-000000000002','30% on conduits',114000000,'dddddddd-0000-0000-0000-000000000002') returning status")" "not_due"
deny "Approve ahead of trigger needs reason" "$(as $PM "update payment_milestones set status='approved' where id='13131313-0000-0000-0000-000000000002'")"
ok "Approve ahead with reason (FR-14.5)"   "$(as $PM "update payment_milestones set status='approved', off_trigger_reason='Mobilisation advance agreed' where id='13131313-0000-0000-0000-000000000002' returning (approved_by='$PM')::text")" "true"
deny "Admin can't approve milestone"       "$(as $AD "update payment_milestones set status='approved' where id='13131313-0000-0000-0000-000000000001'")"
deny "Can't pay an unapproved milestone"   "$(as $PM "insert into payments (project_id,vendor_id,milestone_id,amount_paise,paid_on) values ('$PR','$V1','13131313-0000-0000-0000-000000000001',420000000,'2026-11-29')")"
deny "Payment vendor must match contract"  "$(as $PM "insert into payments (project_id,vendor_id,milestone_id,amount_paise,paid_on) values ('$PR','$V1','13131313-0000-0000-0000-000000000002',114000000,'2026-11-29')")"
ok "Paying approved milestone → paid"      "$(as $PM "insert into payments (project_id,vendor_id,milestone_id,amount_paise,paid_on,reference) values ('$PR','$V2','13131313-0000-0000-0000-000000000002',114000000,'2026-11-29','UTR123')" >/dev/null; $P -c "select status||','||paid_on from payment_milestones where id='13131313-0000-0000-0000-000000000002'")" "paid,2026-11-29"
deny "Paid milestone can't be changed"     "$(as $PM "update payment_milestones set amount_paise=1 where id='13131313-0000-0000-0000-000000000002'")"
deny "Can't mark milestone paid by hand"   "$(as $PM "update payment_milestones set status='paid' where id='13131313-0000-0000-0000-000000000001'")"
ok "Contractor sees own payments only"     "$(as $CO "select count(*) from payments")" "2"
ok "SE sees work orders (read-only)"       "$(as $SE "select count(*) from work_orders")" "2"

echo "== Editing roles (FR-8.2)"
ok "Admin promotes SE → Admin"            "$(as $AD "update project_members set role='admin' where user_id='$SE' and project_id='$PR' returning role")" "admin"
ok "New role applies to their rights"      "$(as $SE "select app.is_manager('$PR')::text")" "true"
deny "Contractor role needs a vendor"     "$(as $AD "update project_members set role='contractor' where user_id='$SE' and project_id='$PR'")"
ok "Non-contractor loses vendor link"      "$(as $AD "update project_members set role='site_engineer', vendor_id='$V1' where user_id='$SE' and project_id='$PR' returning coalesce(vendor_id::text,'none')")" "none"
deny "Can't demote the only PM"           "$(as $AD "update project_members set role='admin' where user_id='$PM' and project_id='$PR'")"
deny "Can't remove the only PM"           "$(as $AD "delete from project_members where user_id='$PM' and project_id='$PR'")"
ok "PM can't change roles (Admin only)"    "$(as $PM "with u as (update project_members set role='admin' where user_id='$SE' and project_id='$PR' returning 1) select count(*) from u")" "0"
ok "Back to Site Engineer"                 "$(as $AD "update project_members set role='site_engineer' where user_id='$SE' and project_id='$PR' returning role")" "site_engineer"

echo "== Invitations (FR-8.2)"
$P -c "insert into auth.users (id, email) values ('99999999-0000-0000-0000-000000000009','new.person@example.com')" >/dev/null
$P -c "insert into project_members (project_id,user_id,role) values ('$PR','99999999-0000-0000-0000-000000000009','site_engineer'); insert into project_invites (project_id,user_id,email,role,invited_by,email_status,send_count) values ('$PR','99999999-0000-0000-0000-000000000009','new.person@example.com','site_engineer','$AD','link_only',1)" >/dev/null
ok "Admin sees pending invitation"         "$(as $AD "select count(*) from project_invites where accepted_at is null")" "1"
ok "Invitee sees own invitation"           "$(as 99999999-0000-0000-0000-000000000009 "select email from project_invites")" "new.person@example.com"
ok "PM doesn't see invitations"            "$(as $PM "select count(*) from project_invites")" "0"
deny "Nobody writes invites from the app"  "$(as $AD "insert into project_invites (project_id,user_id,email,role) values ('$PR','$SE','x@y.z','site_engineer')")"
ok "First sign-in accepts the invitation"  "$($P -c "update auth.users set last_sign_in_at=now() where id='99999999-0000-0000-0000-000000000009'" >/dev/null; $P -c "select (accepted_at is not null)::text from project_invites where user_id='99999999-0000-0000-0000-000000000009'")" "true"
$P -c "insert into auth.users (id, email) values ('99999999-0000-0000-0000-00000000000a','second@example.com'); insert into project_members (project_id,user_id,role) values ('$PR','99999999-0000-0000-0000-00000000000a','site_engineer'); insert into project_invites (project_id,user_id,email,role) values ('$PR','99999999-0000-0000-0000-00000000000a','second@example.com','site_engineer')" >/dev/null
ok "Removing a member withdraws invite"    "$(as $AD "delete from project_members where user_id='99999999-0000-0000-0000-00000000000a'" >/dev/null; $P -c "select count(*) from project_invites where user_id='99999999-0000-0000-0000-00000000000a'")" "0"

echo "== Member phone (WhatsApp invites)"
ok "Admin sets a member's phone"           "$(as $AD "select set_member_phone('$PR','$SE','+91 98765-43210')")" "+919876543210"
ok "Phone is on their profile"             "$($P -c "select phone from profiles where id='$SE'")" "+919876543210"
deny "Phone needs a country code"         "$(as $AD "select set_member_phone('$PR','$SE','98765 43210')")"
deny "PM can't set others' phones"        "$(as $PM "select set_member_phone('$PR','$SE','+919999999999')")"
ok "Admin can clear a phone"               "$(as $AD "select coalesce(set_member_phone('$PR','$SE',''),'cleared')")" "cleared"

echo "== Vendors per project"
ok "Same vendor name allowed on another project" "$($P -c "select count(*) from vendors where name='Shree Mahalakshmi and Co.'")" "2"
ok "PM sees only this project's vendors"   "$(as $PM "select count(*) from vendors")" "2"
as $PM "update vendors set is_active=false where id='$V2'" >/dev/null
ok "Deactivating on one project only"       "$($P -c "select string_agg(id::text||':'||is_active, ',' order by id) from vendors where name like 'Aqua%' or id='$V3'")" "99999999-0000-0000-0000-000000000003:true,bbbbbbbb-0000-0000-0000-000000000002:false"
ok "Other project's vendor untouched"       "$($P -c "select is_active from vendors where id='$V3'")" "t"
deny "PM can't edit another project's vendor" "$(as $PM "update vendors set is_active=false where id='$V3' returning 1" | grep -q 1 && echo ok || echo 'ERROR: no rows')"
deny "Activity can't use another project's vendor" "$(as $PM "update activities set vendor_id='$V3' where id='dddddddd-0000-0000-0000-000000000002'")"
$P -c "update vendors set is_active=true where id='$V2'" >/dev/null
echo "== Reporting views"
ok "Phase progress view (weighted)"     "$(as $PM 'select weighted_progress from phase_progress')" "$($P -c "select round(sum(progress*(planned_end-planned_start+1))/sum(planned_end-planned_start+1),1) from activities")"
echo; echo "RESULT: $pass passed, $fail failed"
