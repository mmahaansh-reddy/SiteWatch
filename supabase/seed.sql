-- SiteWatch demo seed: Foxsense Commercial Building (PRD §1.2, Appendix A). Idempotent.

begin;

insert into public.projects (id, code, name, location, client_name, main_contractor, baseline_start, baseline_end, budget_alert_pct, critical_delay_days)
values (md5('sitewatch:p-foxsense-vnp')::uuid, 'FX-VNP', 'Foxsense Commercial Building', 'Vellanaipatti Road, Coimbatore', 'M/S. Foxsense Innovations', 'Shree Mahalakshmi and Co.', '2026-06-21', '2027-09-30', 90, 3)
on conflict do nothing;

insert into public.vendors (id, name, trade, contact_name, phone, email, payment_terms) values
  (md5('sitewatch:v-smc')::uuid, 'Shree Mahalakshmi and Co.', 'rcc', 'R. Senthil Kumar', '+91 9800430066', 'shreemahalak@example.in', 'Running bills monthly; 5% retention'),
  (md5('sitewatch:v-kem')::uuid, 'Kovai Earth Movers', 'earthwork', 'M. Prakash', '+91 9800422140', 'kovaiearthmo@example.in', 'On completion of excavation'),
  (md5('sitewatch:v-sbm')::uuid, 'Sri Balaji Masonry Works', 'masonry', 'K. Murugan', '+91 9800429735', 'sribalajimas@example.in', 'Fortnightly on measured work'),
  (md5('sitewatch:v-aqp')::uuid, 'Aqua Line Plumbing', 'plumbing', 'S. Ramesh', '+91 9800412905', 'aqualineplum@example.in', '40% conduits, 60% fittings'),
  (md5('sitewatch:v-svf')::uuid, 'Sri Vinayaga Fabrication', 'joinery', 'P. Ganesh', '+91 9800430348', 'srivinayagaf@example.in', 'Per floor on fixing'),
  (md5('sitewatch:v-tns')::uuid, 'Tile n Stone Interiors', 'flooring', 'A. Faizal', '+91 9800431074', 'tilenstonein@example.in', 'Per floor on completion'),
  (md5('sitewatch:v-ccp')::uuid, 'Colour Craft Painters', 'painting', 'D. Vignesh', '+91 9800414393', 'colourcraftp@example.in', 'Per floor; 5% retention')
on conflict do nothing;

insert into public.work_orders (id, project_id, vendor_id, number, title, contract_value_paise) values
  (md5('sitewatch:wo-v-smc')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:v-smc')::uuid, 'WO-001', 'Shree Mahalakshmi and Co. — main contract', 4200000000),
  (md5('sitewatch:wo-v-kem')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:v-kem')::uuid, 'WO-002', 'Kovai Earth Movers — main contract', 185000000),
  (md5('sitewatch:wo-v-sbm')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:v-sbm')::uuid, 'WO-003', 'Sri Balaji Masonry Works — main contract', 620000000),
  (md5('sitewatch:wo-v-aqp')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:v-aqp')::uuid, 'WO-004', 'Aqua Line Plumbing — main contract', 380000000),
  (md5('sitewatch:wo-v-svf')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:v-svf')::uuid, 'WO-005', 'Sri Vinayaga Fabrication — main contract', 275000000),
  (md5('sitewatch:wo-v-tns')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:v-tns')::uuid, 'WO-006', 'Tile n Stone Interiors — main contract', 540000000),
  (md5('sitewatch:wo-v-ccp')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:v-ccp')::uuid, 'WO-007', 'Colour Craft Painters — main contract', 310000000)
on conflict do nothing;

insert into public.phases (id, project_id, name, kind, sort_order) values
  (md5('sitewatch:ph-found')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'Foundation', 'foundation', 0),
  (md5('sitewatch:ph-base')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'Basement', 'basement', 1),
  (md5('sitewatch:ph-stilt')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'Stilt Floor', 'floor', 2),
  (md5('sitewatch:ph-f1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'First Floor', 'floor', 3),
  (md5('sitewatch:ph-f2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'Second Floor', 'floor', 4),
  (md5('sitewatch:ph-f3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'Third Floor', 'floor', 5),
  (md5('sitewatch:ph-f4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'Fourth Floor', 'floor', 6),
  (md5('sitewatch:ph-ext')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'Terrace & External', 'external', 7),
  (md5('sitewatch:ph-hand')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, 'Finishing & Handover', 'handover', 8)
on conflict do nothing;

insert into public.activities (id, project_id, phase_id, name, trade, baseline_start, baseline_end, planned_start, planned_end, actual_start, actual_end, progress, status, vendor_id, sort_order) values
  (md5('sitewatch:ph-found-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-found')::uuid, 'Marking & setting out', 'earthwork', '2026-06-21', '2026-06-23', '2026-06-21', '2026-06-23', '2026-06-21', '2026-06-23', 100, 'completed', md5('sitewatch:v-kem')::uuid, 0),
  (md5('sitewatch:ph-found-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-found')::uuid, 'Earthwork excavation', 'earthwork', '2026-06-22', '2026-07-04', '2026-06-22', '2026-07-04', '2026-06-23', '2026-07-10', 100, 'completed', md5('sitewatch:v-kem')::uuid, 1),
  (md5('sitewatch:ph-found-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-found')::uuid, 'Lift-pit works', 'rcc', '2026-07-02', '2026-07-10', '2026-07-02', '2026-07-10', '2026-07-02', '2026-07-10', 100, 'completed', md5('sitewatch:v-smc')::uuid, 2),
  (md5('sitewatch:ph-found-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-found')::uuid, 'PCC below raft', 'rcc', '2026-07-08', '2026-07-14', '2026-07-08', '2026-07-14', '2026-07-08', '2026-07-14', 100, 'completed', md5('sitewatch:v-smc')::uuid, 3),
  (md5('sitewatch:ph-found-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-found')::uuid, 'Footing base', 'rcc', '2026-07-12', '2026-07-20', '2026-07-12', '2026-07-20', '2026-07-13', '2026-07-24', 100, 'completed', md5('sitewatch:v-smc')::uuid, 4),
  (md5('sitewatch:ph-found-a6')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-found')::uuid, 'Raft & retaining-wall RCC', 'rcc', '2026-07-18', '2026-07-29', '2026-07-18', '2026-07-29', '2026-07-19', '2026-08-01', 100, 'completed', md5('sitewatch:v-smc')::uuid, 5),
  (md5('sitewatch:ph-base-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-base')::uuid, 'Column & lift-wall RCC (basement)', 'rcc', '2026-07-24', '2026-08-20', '2026-07-24', '2026-08-20', '2026-07-24', '2026-08-20', 100, 'completed', md5('sitewatch:v-smc')::uuid, 0),
  (md5('sitewatch:ph-base-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-base')::uuid, 'Basement roof slab', 'rcc', '2026-08-16', '2026-09-12', '2026-08-16', '2026-09-12', '2026-08-17', '2026-09-14', 100, 'completed', md5('sitewatch:v-smc')::uuid, 1),
  (md5('sitewatch:ph-base-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-base')::uuid, 'Ramp slab & beam', 'rcc', '2026-09-04', '2026-09-27', '2026-09-04', '2026-09-27', '2026-09-04', '2026-09-27', 100, 'completed', md5('sitewatch:v-smc')::uuid, 2),
  (md5('sitewatch:ph-base-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-base')::uuid, 'Basement waterproofing', 'waterproofing', '2026-09-16', '2026-10-03', '2026-09-16', '2026-10-03', '2026-09-16', '2026-10-03', 100, 'completed', md5('sitewatch:v-smc')::uuid, 3),
  (md5('sitewatch:ph-base-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-base')::uuid, 'Backfilling', 'earthwork', '2026-09-27', '2026-10-09', '2026-09-27', '2026-10-09', '2026-09-27', '2026-10-09', 100, 'completed', md5('sitewatch:v-kem')::uuid, 4),
  (md5('sitewatch:ph-stilt-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'Column & roof slab RCC — Stilt Floor', 'rcc', '2026-09-19', '2026-10-13', '2026-09-19', '2026-10-13', '2026-09-19', '2026-10-13', 100, 'completed', md5('sitewatch:v-smc')::uuid, 0),
  (md5('sitewatch:ph-stilt-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'Slab deshuttering — Stilt Floor', 'rcc', '2026-10-13', '2026-10-23', '2026-10-13', '2026-10-23', '2026-10-13', '2026-10-23', 100, 'completed', md5('sitewatch:v-smc')::uuid, 1),
  (md5('sitewatch:ph-stilt-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'AAC / solid block masonry — Stilt Floor', 'masonry', '2026-10-19', '2026-11-15', '2026-10-19', '2026-11-15', '2026-10-19', '2026-11-15', 100, 'completed', md5('sitewatch:v-sbm')::uuid, 2),
  (md5('sitewatch:ph-stilt-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'Lintel & sunshade — Stilt Floor', 'rcc', '2026-11-05', '2026-11-19', '2026-11-05', '2026-11-19', '2026-11-05', null, 70, 'in_progress', md5('sitewatch:v-smc')::uuid, 3),
  (md5('sitewatch:ph-stilt-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'Grill / joinery fixing — Stilt Floor', 'joinery', '2026-11-15', '2026-11-28', '2026-11-15', '2026-11-28', '2026-11-15', null, 39, 'in_progress', md5('sitewatch:v-svf')::uuid, 4),
  (md5('sitewatch:ph-stilt-a6')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'Concealed plumbing conduits — Stilt Floor', 'plumbing', '2026-11-19', '2026-12-06', '2026-11-19', '2026-12-06', '2026-11-19', null, 6, 'in_progress', md5('sitewatch:v-aqp')::uuid, 5),
  (md5('sitewatch:ph-stilt-a7')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'Internal plastering — Stilt Floor', 'plastering', '2026-12-02', '2026-12-29', '2026-12-02', '2026-12-29', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 6),
  (md5('sitewatch:ph-stilt-a8')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'Flooring & wall tiling — Stilt Floor', 'flooring', '2026-12-25', '2027-01-19', '2026-12-25', '2027-01-19', null, null, 0, 'not_started', md5('sitewatch:v-tns')::uuid, 7),
  (md5('sitewatch:ph-stilt-a9')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-stilt')::uuid, 'Internal painting — Stilt Floor', 'painting', '2027-01-12', '2027-02-01', '2027-01-12', '2027-02-01', null, null, 0, 'not_started', md5('sitewatch:v-ccp')::uuid, 8),
  (md5('sitewatch:ph-f1-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'Column & roof slab RCC — First Floor', 'rcc', '2026-11-16', '2026-12-07', '2026-11-16', '2026-12-07', '2026-11-16', null, 13, 'in_progress', md5('sitewatch:v-smc')::uuid, 0),
  (md5('sitewatch:ph-f1-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'Slab deshuttering — First Floor', 'rcc', '2026-12-07', '2026-12-16', '2026-12-07', '2026-12-16', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 1),
  (md5('sitewatch:ph-f1-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'AAC / solid block masonry — First Floor', 'masonry', '2026-12-12', '2027-01-05', '2026-12-12', '2027-01-05', null, null, 0, 'not_started', md5('sitewatch:v-sbm')::uuid, 2),
  (md5('sitewatch:ph-f1-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'Lintel & sunshade — First Floor', 'rcc', '2026-12-28', '2027-01-09', '2026-12-28', '2027-01-09', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 3),
  (md5('sitewatch:ph-f1-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'Grill / joinery fixing — First Floor', 'joinery', '2027-01-05', '2027-01-17', '2027-01-05', '2027-01-17', null, null, 0, 'not_started', md5('sitewatch:v-svf')::uuid, 4),
  (md5('sitewatch:ph-f1-a6')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'Concealed plumbing conduits — First Floor', 'plumbing', '2027-01-09', '2027-01-24', '2027-01-09', '2027-01-24', null, null, 0, 'not_started', md5('sitewatch:v-aqp')::uuid, 5),
  (md5('sitewatch:ph-f1-a7')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'Internal plastering — First Floor', 'plastering', '2027-01-20', '2027-02-13', '2027-01-20', '2027-02-13', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 6),
  (md5('sitewatch:ph-f1-a8')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'Flooring & wall tiling — First Floor', 'flooring', '2027-02-10', '2027-03-03', '2027-02-10', '2027-03-03', null, null, 0, 'not_started', md5('sitewatch:v-tns')::uuid, 7),
  (md5('sitewatch:ph-f1-a9')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f1')::uuid, 'Internal painting — First Floor', 'painting', '2027-02-25', '2027-03-15', '2027-02-25', '2027-03-15', null, null, 0, 'not_started', md5('sitewatch:v-ccp')::uuid, 8),
  (md5('sitewatch:ph-f2-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'Column & roof slab RCC — Second Floor', 'rcc', '2026-12-16', '2027-01-09', '2026-12-16', '2027-01-09', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 0),
  (md5('sitewatch:ph-f2-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'Slab deshuttering — Second Floor', 'rcc', '2027-01-09', '2027-01-18', '2027-01-09', '2027-01-18', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 1),
  (md5('sitewatch:ph-f2-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'AAC / solid block masonry — Second Floor', 'masonry', '2027-01-14', '2027-02-09', '2027-01-14', '2027-02-09', null, null, 0, 'not_started', md5('sitewatch:v-sbm')::uuid, 2),
  (md5('sitewatch:ph-f2-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'Lintel & sunshade — Second Floor', 'rcc', '2027-01-31', '2027-02-13', '2027-01-31', '2027-02-13', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 3),
  (md5('sitewatch:ph-f2-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'Grill / joinery fixing — Second Floor', 'joinery', '2027-02-09', '2027-02-23', '2027-02-09', '2027-02-23', null, null, 0, 'not_started', md5('sitewatch:v-svf')::uuid, 4),
  (md5('sitewatch:ph-f2-a6')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'Concealed plumbing conduits — Second Floor', 'plumbing', '2027-02-13', '2027-03-03', '2027-02-13', '2027-03-03', null, null, 0, 'not_started', md5('sitewatch:v-aqp')::uuid, 5),
  (md5('sitewatch:ph-f2-a7')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'Internal plastering — Second Floor', 'plastering', '2027-02-27', '2027-03-25', '2027-02-27', '2027-03-25', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 6),
  (md5('sitewatch:ph-f2-a8')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'Flooring & wall tiling — Second Floor', 'flooring', '2027-03-21', '2027-04-14', '2027-03-21', '2027-04-14', null, null, 0, 'not_started', md5('sitewatch:v-tns')::uuid, 7),
  (md5('sitewatch:ph-f2-a9')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f2')::uuid, 'Internal painting — Second Floor', 'painting', '2027-04-07', '2027-04-27', '2027-04-07', '2027-04-27', null, null, 0, 'not_started', md5('sitewatch:v-ccp')::uuid, 8),
  (md5('sitewatch:ph-f3-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'Column & roof slab RCC — Third Floor', 'rcc', '2027-01-28', '2027-02-21', '2027-01-28', '2027-02-21', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 0),
  (md5('sitewatch:ph-f3-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'Slab deshuttering — Third Floor', 'rcc', '2027-02-21', '2027-03-02', '2027-02-21', '2027-03-02', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 1),
  (md5('sitewatch:ph-f3-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'AAC / solid block masonry — Third Floor', 'masonry', '2027-02-26', '2027-03-24', '2027-02-26', '2027-03-24', null, null, 0, 'not_started', md5('sitewatch:v-sbm')::uuid, 2),
  (md5('sitewatch:ph-f3-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'Lintel & sunshade — Third Floor', 'rcc', '2027-03-15', '2027-03-28', '2027-03-15', '2027-03-28', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 3),
  (md5('sitewatch:ph-f3-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'Grill / joinery fixing — Third Floor', 'joinery', '2027-03-24', '2027-04-07', '2027-03-24', '2027-04-07', null, null, 0, 'not_started', md5('sitewatch:v-svf')::uuid, 4),
  (md5('sitewatch:ph-f3-a6')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'Concealed plumbing conduits — Third Floor', 'plumbing', '2027-03-28', '2027-04-15', '2027-03-28', '2027-04-15', null, null, 0, 'not_started', md5('sitewatch:v-aqp')::uuid, 5),
  (md5('sitewatch:ph-f3-a7')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'Internal plastering — Third Floor', 'plastering', '2027-04-11', '2027-05-07', '2027-04-11', '2027-05-07', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 6),
  (md5('sitewatch:ph-f3-a8')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'Flooring & wall tiling — Third Floor', 'flooring', '2027-05-03', '2027-05-27', '2027-05-03', '2027-05-27', null, null, 0, 'not_started', md5('sitewatch:v-tns')::uuid, 7),
  (md5('sitewatch:ph-f3-a9')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f3')::uuid, 'Internal painting — Third Floor', 'painting', '2027-05-20', '2027-06-09', '2027-05-20', '2027-06-09', null, null, 0, 'not_started', md5('sitewatch:v-ccp')::uuid, 8),
  (md5('sitewatch:ph-f4-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'Column & roof slab RCC — Fourth Floor', 'rcc', '2027-03-12', '2027-04-05', '2027-03-12', '2027-04-05', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 0),
  (md5('sitewatch:ph-f4-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'Slab deshuttering — Fourth Floor', 'rcc', '2027-04-05', '2027-04-14', '2027-04-05', '2027-04-14', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 1),
  (md5('sitewatch:ph-f4-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'AAC / solid block masonry — Fourth Floor', 'masonry', '2027-04-10', '2027-05-06', '2027-04-10', '2027-05-06', null, null, 0, 'not_started', md5('sitewatch:v-sbm')::uuid, 2),
  (md5('sitewatch:ph-f4-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'Lintel & sunshade — Fourth Floor', 'rcc', '2027-04-27', '2027-05-10', '2027-04-27', '2027-05-10', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 3),
  (md5('sitewatch:ph-f4-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'Grill / joinery fixing — Fourth Floor', 'joinery', '2027-05-06', '2027-05-20', '2027-05-06', '2027-05-20', null, null, 0, 'not_started', md5('sitewatch:v-svf')::uuid, 4),
  (md5('sitewatch:ph-f4-a6')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'Concealed plumbing conduits — Fourth Floor', 'plumbing', '2027-05-10', '2027-05-28', '2027-05-10', '2027-05-28', null, null, 0, 'not_started', md5('sitewatch:v-aqp')::uuid, 5),
  (md5('sitewatch:ph-f4-a7')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'Internal plastering — Fourth Floor', 'plastering', '2027-05-24', '2027-06-19', '2027-05-24', '2027-06-19', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 6),
  (md5('sitewatch:ph-f4-a8')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'Flooring & wall tiling — Fourth Floor', 'flooring', '2027-06-15', '2027-07-09', '2027-06-15', '2027-07-09', null, null, 0, 'not_started', md5('sitewatch:v-tns')::uuid, 7),
  (md5('sitewatch:ph-f4-a9')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-f4')::uuid, 'Internal painting — Fourth Floor', 'painting', '2027-07-02', '2027-07-22', '2027-07-02', '2027-07-22', null, null, 0, 'not_started', md5('sitewatch:v-ccp')::uuid, 8),
  (md5('sitewatch:ph-ext-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-ext')::uuid, 'Terrace masonry', 'masonry', '2027-04-24', '2027-05-25', '2027-04-24', '2027-05-25', null, null, 0, 'not_started', md5('sitewatch:v-sbm')::uuid, 0),
  (md5('sitewatch:ph-ext-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-ext')::uuid, 'Terrace plastering & flooring', 'plastering', '2027-05-18', '2027-06-24', '2027-05-18', '2027-06-24', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 1),
  (md5('sitewatch:ph-ext-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-ext')::uuid, 'Weathering course', 'waterproofing', '2027-06-06', '2027-07-06', '2027-06-06', '2027-07-06', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 2),
  (md5('sitewatch:ph-ext-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-ext')::uuid, 'External plastering', 'plastering', '2027-05-31', '2027-07-31', '2027-05-31', '2027-07-31', null, null, 0, 'not_started', md5('sitewatch:v-smc')::uuid, 3),
  (md5('sitewatch:ph-ext-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-ext')::uuid, 'External painting', 'painting', '2027-07-18', '2027-08-24', '2027-07-18', '2027-08-24', null, null, 0, 'not_started', md5('sitewatch:v-ccp')::uuid, 4),
  (md5('sitewatch:ph-hand-a1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-hand')::uuid, 'Joinery fixing — all floors', 'joinery', '2027-07-05', '2027-08-13', '2027-07-05', '2027-08-13', null, null, 0, 'not_started', md5('sitewatch:v-svf')::uuid, 0),
  (md5('sitewatch:ph-hand-a2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-hand')::uuid, 'Plumbing fittings', 'plumbing', '2027-07-27', '2027-08-31', '2027-07-27', '2027-08-31', null, null, 0, 'not_started', md5('sitewatch:v-aqp')::uuid, 1),
  (md5('sitewatch:ph-hand-a3')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-hand')::uuid, 'Hand rails', 'joinery', '2027-08-13', '2027-09-04', '2027-08-13', '2027-09-04', null, null, 0, 'not_started', md5('sitewatch:v-svf')::uuid, 2),
  (md5('sitewatch:ph-hand-a4')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-hand')::uuid, 'Cleaning', 'general', '2027-09-04', '2027-09-21', '2027-09-04', '2027-09-21', null, null, 0, 'not_started', null, 3),
  (md5('sitewatch:ph-hand-a5')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:ph-hand')::uuid, 'Handover', 'general', '2027-09-26', '2027-09-30', '2027-09-26', '2027-09-30', null, null, 0, 'not_started', null, 4)
on conflict do nothing;

update public.activities a set predecessor_id = v.pred from (values
  (md5('sitewatch:ph-found-a2')::uuid, md5('sitewatch:ph-found-a1')::uuid),
  (md5('sitewatch:ph-found-a3')::uuid, md5('sitewatch:ph-found-a2')::uuid),
  (md5('sitewatch:ph-found-a4')::uuid, md5('sitewatch:ph-found-a3')::uuid),
  (md5('sitewatch:ph-found-a5')::uuid, md5('sitewatch:ph-found-a4')::uuid),
  (md5('sitewatch:ph-found-a6')::uuid, md5('sitewatch:ph-found-a5')::uuid),
  (md5('sitewatch:ph-base-a2')::uuid, md5('sitewatch:ph-base-a1')::uuid),
  (md5('sitewatch:ph-base-a3')::uuid, md5('sitewatch:ph-base-a2')::uuid),
  (md5('sitewatch:ph-base-a4')::uuid, md5('sitewatch:ph-base-a3')::uuid),
  (md5('sitewatch:ph-base-a5')::uuid, md5('sitewatch:ph-base-a4')::uuid),
  (md5('sitewatch:ph-stilt-a2')::uuid, md5('sitewatch:ph-stilt-a1')::uuid),
  (md5('sitewatch:ph-stilt-a3')::uuid, md5('sitewatch:ph-stilt-a2')::uuid),
  (md5('sitewatch:ph-stilt-a4')::uuid, md5('sitewatch:ph-stilt-a3')::uuid),
  (md5('sitewatch:ph-stilt-a5')::uuid, md5('sitewatch:ph-stilt-a4')::uuid),
  (md5('sitewatch:ph-stilt-a6')::uuid, md5('sitewatch:ph-stilt-a5')::uuid),
  (md5('sitewatch:ph-stilt-a7')::uuid, md5('sitewatch:ph-stilt-a6')::uuid),
  (md5('sitewatch:ph-stilt-a8')::uuid, md5('sitewatch:ph-stilt-a7')::uuid),
  (md5('sitewatch:ph-stilt-a9')::uuid, md5('sitewatch:ph-stilt-a8')::uuid),
  (md5('sitewatch:ph-f1-a2')::uuid, md5('sitewatch:ph-f1-a1')::uuid),
  (md5('sitewatch:ph-f1-a3')::uuid, md5('sitewatch:ph-f1-a2')::uuid),
  (md5('sitewatch:ph-f1-a4')::uuid, md5('sitewatch:ph-f1-a3')::uuid),
  (md5('sitewatch:ph-f1-a5')::uuid, md5('sitewatch:ph-f1-a4')::uuid),
  (md5('sitewatch:ph-f1-a6')::uuid, md5('sitewatch:ph-f1-a5')::uuid),
  (md5('sitewatch:ph-f1-a7')::uuid, md5('sitewatch:ph-f1-a6')::uuid),
  (md5('sitewatch:ph-f1-a8')::uuid, md5('sitewatch:ph-f1-a7')::uuid),
  (md5('sitewatch:ph-f1-a9')::uuid, md5('sitewatch:ph-f1-a8')::uuid),
  (md5('sitewatch:ph-f2-a2')::uuid, md5('sitewatch:ph-f2-a1')::uuid),
  (md5('sitewatch:ph-f2-a3')::uuid, md5('sitewatch:ph-f2-a2')::uuid),
  (md5('sitewatch:ph-f2-a4')::uuid, md5('sitewatch:ph-f2-a3')::uuid),
  (md5('sitewatch:ph-f2-a5')::uuid, md5('sitewatch:ph-f2-a4')::uuid),
  (md5('sitewatch:ph-f2-a6')::uuid, md5('sitewatch:ph-f2-a5')::uuid),
  (md5('sitewatch:ph-f2-a7')::uuid, md5('sitewatch:ph-f2-a6')::uuid),
  (md5('sitewatch:ph-f2-a8')::uuid, md5('sitewatch:ph-f2-a7')::uuid),
  (md5('sitewatch:ph-f2-a9')::uuid, md5('sitewatch:ph-f2-a8')::uuid),
  (md5('sitewatch:ph-f3-a2')::uuid, md5('sitewatch:ph-f3-a1')::uuid),
  (md5('sitewatch:ph-f3-a3')::uuid, md5('sitewatch:ph-f3-a2')::uuid),
  (md5('sitewatch:ph-f3-a4')::uuid, md5('sitewatch:ph-f3-a3')::uuid),
  (md5('sitewatch:ph-f3-a5')::uuid, md5('sitewatch:ph-f3-a4')::uuid),
  (md5('sitewatch:ph-f3-a6')::uuid, md5('sitewatch:ph-f3-a5')::uuid),
  (md5('sitewatch:ph-f3-a7')::uuid, md5('sitewatch:ph-f3-a6')::uuid),
  (md5('sitewatch:ph-f3-a8')::uuid, md5('sitewatch:ph-f3-a7')::uuid),
  (md5('sitewatch:ph-f3-a9')::uuid, md5('sitewatch:ph-f3-a8')::uuid),
  (md5('sitewatch:ph-f4-a2')::uuid, md5('sitewatch:ph-f4-a1')::uuid),
  (md5('sitewatch:ph-f4-a3')::uuid, md5('sitewatch:ph-f4-a2')::uuid),
  (md5('sitewatch:ph-f4-a4')::uuid, md5('sitewatch:ph-f4-a3')::uuid),
  (md5('sitewatch:ph-f4-a5')::uuid, md5('sitewatch:ph-f4-a4')::uuid),
  (md5('sitewatch:ph-f4-a6')::uuid, md5('sitewatch:ph-f4-a5')::uuid),
  (md5('sitewatch:ph-f4-a7')::uuid, md5('sitewatch:ph-f4-a6')::uuid),
  (md5('sitewatch:ph-f4-a8')::uuid, md5('sitewatch:ph-f4-a7')::uuid),
  (md5('sitewatch:ph-f4-a9')::uuid, md5('sitewatch:ph-f4-a8')::uuid),
  (md5('sitewatch:ph-ext-a2')::uuid, md5('sitewatch:ph-ext-a1')::uuid),
  (md5('sitewatch:ph-ext-a3')::uuid, md5('sitewatch:ph-ext-a2')::uuid),
  (md5('sitewatch:ph-ext-a4')::uuid, md5('sitewatch:ph-ext-a3')::uuid),
  (md5('sitewatch:ph-ext-a5')::uuid, md5('sitewatch:ph-ext-a4')::uuid),
  (md5('sitewatch:ph-hand-a2')::uuid, md5('sitewatch:ph-hand-a1')::uuid),
  (md5('sitewatch:ph-hand-a3')::uuid, md5('sitewatch:ph-hand-a2')::uuid),
  (md5('sitewatch:ph-hand-a4')::uuid, md5('sitewatch:ph-hand-a3')::uuid),
  (md5('sitewatch:ph-hand-a5')::uuid, md5('sitewatch:ph-hand-a4')::uuid)
) as v(id, pred) where a.id = v.id and a.predecessor_id is null;

insert into public.payment_milestones (id, project_id, work_order_id, label, pct_of_contract, amount_paise, trigger_phase_id, sort_order) values
  (md5('sitewatch:ms-smc-1')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:wo-v-smc')::uuid, '40% on basement roof slab completion', 40, 1680000000, md5('sitewatch:ph-base')::uuid, 1),
  (md5('sitewatch:ms-smc-2')::uuid, md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:wo-v-smc')::uuid, '30% on stilt floor completion', 30, 1260000000, md5('sitewatch:ph-stilt')::uuid, 2)
on conflict do nothing;

insert into public.materials (id, name, unit, category) values
  (md5('sitewatch:mat-OPC 53 grade cement')::uuid, 'OPC 53 grade cement', 'bag', 'cement'),
  (md5('sitewatch:mat-TMT steel Fe500D')::uuid, 'TMT steel Fe500D', 'kg', 'steel'),
  (md5('sitewatch:mat-AAC blocks 600x200x200')::uuid, 'AAC blocks 600x200x200', 'nos', 'blocks'),
  (md5('sitewatch:mat-M-sand')::uuid, 'M-sand', 'm3', 'sand'),
  (md5('sitewatch:mat-P-sand')::uuid, 'P-sand', 'm3', 'sand'),
  (md5('sitewatch:mat-20mm aggregate')::uuid, '20mm aggregate', 'm3', 'aggregate'),
  (md5('sitewatch:mat-Vitrified floor tiles 600x600')::uuid, 'Vitrified floor tiles 600x600', 'box', 'tiles'),
  (md5('sitewatch:mat-Interior emulsion paint')::uuid, 'Interior emulsion paint', 'litre', 'paint'),
  (md5('sitewatch:mat-CPVC pipe 1 inch')::uuid, 'CPVC pipe 1 inch', 'm', 'plumbing'),
  (md5('sitewatch:mat-PVC conduit 25mm')::uuid, 'PVC conduit 25mm', 'm', 'electrical')
on conflict do nothing;

insert into public.project_materials (project_id, material_id, reorder_level) values
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-OPC 53 grade cement')::uuid, 200),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-TMT steel Fe500D')::uuid, 2000),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-AAC blocks 600x200x200')::uuid, 1500),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-M-sand')::uuid, 20),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-P-sand')::uuid, 10),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-20mm aggregate')::uuid, 20),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-Vitrified floor tiles 600x600')::uuid, 50),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-Interior emulsion paint')::uuid, 100),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-CPVC pipe 1 inch')::uuid, 100),
  (md5('sitewatch:p-foxsense-vnp')::uuid, md5('sitewatch:mat-PVC conduit 25mm')::uuid, 200)
on conflict do nothing;

-- Milestones whose trigger phase is already complete start as Due (FR-14.2).
update public.payment_milestones m
   set status = 'due', due_at = now(), triggered_progress = 100
 where m.status = 'not_due'
   and m.trigger_phase_id is not null
   and not exists (select 1 from public.activities a where a.phase_id = m.trigger_phase_id and a.status <> 'completed');

commit;
