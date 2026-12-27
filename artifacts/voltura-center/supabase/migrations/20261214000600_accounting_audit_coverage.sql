create trigger inventory_movements_audit
  after insert or update or delete on public.inventory_movements
  for each row execute function public.log_accounting_change();

create trigger zakat_assessments_audit
  after insert or update or delete on public.zakat_assessments
  for each row execute function public.log_accounting_change();
