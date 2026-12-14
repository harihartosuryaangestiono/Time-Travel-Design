BEGIN;

UPDATE public.organizations
SET address = 'Jl. Melur No. 9, Pangkalan Jati, Cinere, Depok',
    phone = NULL,
    email = 'timetraveldnb@gmail.com',
    updated_at = now();

COMMIT;
