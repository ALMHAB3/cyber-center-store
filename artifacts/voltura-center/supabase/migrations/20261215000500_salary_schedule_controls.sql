create or replace function public.get_monthly_salary_generation_status()
returns table (
  job_exists boolean,
  run_status text,
  started_at timestamptz,
  finished_at timestamptz,
  details text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job_id bigint;
  v_status text;
  v_started_at timestamptz;
  v_finished_at timestamptz;
  v_return_message text;
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;

  select
    j.jobid,
    r.status::text,
    r.start_time,
    r.end_time,
    r.return_message
  into
    v_job_id,
    v_status,
    v_started_at,
    v_finished_at,
    v_return_message
  from (select 1) as seed
  left join cron.job j
    on j.jobname = 'voltura-monthly-salaries'
  left join lateral (
    select d.status, d.start_time, d.end_time, d.return_message
    from cron.job_run_details d
    where d.jobid = j.jobid
    order by d.start_time desc, d.runid desc
    limit 1
  ) r on true;

  return query
  select
    v_job_id is not null,
    case
      when v_job_id is null then 'missing_job'
      when v_status is null then 'not_run'
      else v_status
    end,
    v_started_at,
    v_finished_at,
    case
      when v_job_id is null then 'الجدولة الشهرية غير مفعلة'
      when v_status is null then 'لم يُسجل تشغيل مجدول حتى الآن'
      when v_status = 'failed' then left(coalesce(v_return_message, 'سبب الفشل غير متاح'), 1000)
      when v_status = 'succeeded' then 'اكتمل آخر تشغيل بنجاح'
      else left(coalesce(v_return_message, v_status), 1000)
    end;
end;
$$;

revoke all on function public.get_monthly_salary_generation_status()
  from public, anon, service_role;
grant execute on function public.get_monthly_salary_generation_status()
  to authenticated;

comment on function public.get_monthly_salary_generation_status() is
  'Admin-only status and error detail for the scheduled monthly salary generation job.';

notify pgrst, 'reload schema';
