-- Register the Week 5 assessment without modifying existing definitions or student records.
INSERT INTO public.notebook_test_definitions (test_id,title,section_limits,max_marks) VALUES ('week5-day35-cumulative-oral','Week 5 — Day 35 cumulative assessment','{"recall":5,"grammar":10,"sentences":5,"reading":5,"listening":5,"writing":5,"speaking":15}'::jsonb,50) ON CONFLICT (test_id) DO NOTHING;
