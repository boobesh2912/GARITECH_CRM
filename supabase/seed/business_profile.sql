-- Gari Tech HQ: default business details printed on invoices (taken from the owner's existing invoice template).
-- Added once; edit any time in the app: Invoices → Business details. Never overwrites what you already saved.
insert into public.business_profile (id, display_name, phone, email, website, city, invoice_prefix, show_invoice_number, thank_you, default_notes)
values (true, 'Gari Tech', '+91 63821 14988', 'garitech.in@gmail.com', 'www.garitech.in', 'Chennai', 'GT', true, 'Thank You!',
        E'50% Advance: Due at the start of the project to initiate work.\nRemaining Payment: Due after successful completion.\n1 month of free website maintenance post-launch.')
on conflict (id) do nothing;
