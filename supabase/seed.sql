-- Datos ficticios para desarrollo local. Deterministas salvo las fechas, relativas a now().
-- Coordenadas aproximadas de barrios de Cochabamba (no son direcciones de nadie).
-- Los WhatsApp usan el patrón +5910000000N: ningún número boliviano empieza con 0 tras el prefijo 591, no pueden existir.

-- 5 usuarios sin contraseña usable (encrypted_password nulo). El trigger crea sus profiles.
-- GoTrue lee estos tokens como texto no nulo: con null, el listado admin de usuarios responde 500.
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new)
select ('a0000000-0000-4000-8000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'usuario' || n || '@example.com', now(), now(), '', '', '', ''
from generate_series(1, 5) n;

update public.profiles p set display_name = v.name, whatsapp = '+5910000000' || v.n
from (values (1, 'Lucía'), (2, 'Marcelo'), (3, 'Daniela'), (4, 'Rodrigo'), (5, 'Camila')) v (n, name)
where p.id = ('a0000000-0000-4000-8000-00000000000' || v.n)::uuid;

-- Se desactiva el trigger solo aquí para que created_at/public_after sean coherentes con seen_at.
alter table public.reports disable trigger reports_before_write;

insert into public.reports (id, created_at, author_id, kind, status, name, description,
  verification_question, location, seen_at, public_after)
select ('c1a41a00-0000-4000-8000-' || lpad(v.n::text, 12, '0'))::uuid,
  now() - v.days * interval '1 day' + interval '10 minutes',
  ('a0000000-0000-4000-8000-00000000000' || v.author)::uuid,
  v.kind::public.report_kind, v.status::public.report_status, v.name, v.descr, v.q,
  extensions.st_setsrid(extensions.st_makepoint(v.lon, v.lat), 4326)::extensions.geography,
  now() - v.days * interval '1 day',
  now() - v.days * interval '1 day' + interval '10 minutes'
    + case when v.kind in ('sighted', 'community') then interval '30 minutes' else interval '0' end
from (values
  -- n, autor, kind, status, nombre, descripción, pregunta, lat, lon, días atrás
  (1, 1, 'lost', 'active', 'Toby', 'Se escapó por el portón abierto. Responde a su nombre y le encanta la pelota.', '¿Qué tiene en la oreja izquierda?', -17.3734, -66.1597, 2.5),
  (2, 2, 'lost', 'active', 'Luna', 'Salió corriendo cuando pasó la moto. Es tímida, no la persigas: llámanos.', '¿De qué color es su collar?', -17.3938, -66.1570, 1.2),
  (3, 3, 'lost', 'reunited', 'Canela', 'Ya volvió a casa. Gracias a quien la vio por la Recoleta.', null, -17.3870, -66.1490, 12),
  (4, 4, 'lost', 'active', 'Max', 'Perro grande, juguetón. Se perdió cerca de la laguna Alalay durante un paseo.', '¿Cómo se llama su hermano?', -17.4060, -66.1380, 5),
  (5, 5, 'lost', 'active', 'Pelusa', 'Pequeña y peluda, con una mancha blanca en el pecho. Tiene miedo a los ruidos fuertes.', '¿Qué juguete lleva siempre?', -17.4180, -66.1350, 0.8),
  (6, 1, 'lost', 'active', 'Rocky', 'Se soltó de la correa en el parque. No muerde, solo se asusta.', '¿Cuántos años tiene?', -17.3680, -66.1440, 9),
  (7, 2, 'lost', 'closed', 'Bruno', 'Ya no lo buscamos: lo encontró un vecino. Gracias por compartir.', null, -17.3999, -66.1722, 20),
  (8, 3, 'lost', 'active', 'Mora', 'Pelaje oscuro, ojos color miel. Se escapó de la casa de mi tía.', '¿Qué comando conoce?', -17.3780, -66.1850, 3.4),
  (9, 4, 'lost', 'active', 'Chato', 'Cojea un poquito de la pata de atrás. Se perdió de noche.', '¿Cuál pata?', -17.4090, -66.1620, 14),
  (10, 5, 'lost', 'active', 'Nube', 'Blanca y esponjosa, con collar rojo. Es muy cariñosa con los niños.', '¿Cómo se llama la dueña?', -17.3667, -66.1600, 6.5),
  (11, 2, 'sighted', 'active', null, 'Perro café con collar azul caminando solo por la avenida. Parecía tranquilo.', null, -17.3910, -66.1530, 0.2),
  (12, 3, 'sighted', 'active', null, 'Lo vi comiendo cerca del mercado. Se dejó acercar pero no tenía chapita.', null, -17.3950, -66.1600, 0.6),
  (13, 4, 'sighted', 'active', null, 'Perrita negra pequeña, muy asustada, debajo de un auto estacionado.', null, -17.3770, -66.1330, 1.1),
  (14, 5, 'sighted', 'active', null, 'Cachorro crema que seguía a la gente en la plaza. Sin collar.', null, -17.3938, -66.1570, 0.4),
  (15, 1, 'sighted', 'closed', null, 'Perro grande cruzando la avenida. Ya no está, aviso cerrado.', null, -17.4000, -66.1500, 16),
  (16, 2, 'sighted', 'active', null, 'Tricolor, parecía perdido, olfateando las puertas de las casas.', null, -17.3730, -66.1580, 2.0),
  (17, 3, 'sighted', 'active', null, 'Dos perros jugando junto al canal; uno tiene collar rojo.', null, -17.4120, -66.1400, 3.0),
  (18, 4, 'sighted', 'active', null, 'Aviso ocultado por moderación (reportes de otros usuarios).', null, -17.3850, -66.1680, 7),
  (19, 5, 'sighted', 'active', null, 'Perro color miel con una cicatriz en el hocico, tranquilo.', null, -17.3720, -66.1900, 4.5),
  (20, 1, 'sighted', 'active', null, 'Pequeño, gris, con arnés. Seguramente tiene dueño; estaba cerca del colegio.', null, -17.3600, -66.1250, 8),
  (21, 2, 'sighted', 'active', null, 'Mediano, negro con pecho blanco, caminando por la ciclovía.', null, -17.4300, -66.1700, 10),
  (22, 3, 'sighted', 'active', null, 'Perrita café claro, muy flaca, bebiendo de una acequia.', null, -17.3830, -66.1250, 1.8),
  (23, 4, 'sheltered', 'active', 'Sin nombre', 'La tenemos en casa mientras buscamos a su familia. Come bien y está sana.', '¿Qué señas tiene en el lomo?', -17.4010, -66.1470, 2.2),
  (24, 5, 'sheltered', 'active', 'Manchas', 'Lo recogimos herido de una pata; ya lo vio el veterinario. Está tranquilo.', '¿Qué lo asusta?', -17.3790, -66.1550, 5.5),
  (25, 1, 'sheltered', 'reunited', 'Dulce', 'Ya se reunió con su familia. Gracias.', null, -17.3900, -66.1620, 13),
  (26, 2, 'sheltered', 'active', 'Peque', 'Cachorro encontrado en la calle. Lo cuidamos en casa hasta encontrar a su gente.', '¿Cuál es su comida favorita?', -17.4150, -66.1300, 0.9),
  (27, 3, 'community', 'active', 'Don Pepe', 'Vive en la esquina de la panadería. Todos en el barrio lo quieren y lo alimentan.', null, -17.3990, -66.1450, 18),
  (28, 4, 'community', 'active', 'La Negra', 'Cuida la cuadra desde hace años. Está vacunada, el barrio la cuida entre todos.', null, -17.3760, -66.1700, 25),
  (29, 5, 'community', 'active', 'Churrasco', 'Duerme frente a la tienda. Tranquilo con los niños; le dejamos agua cada día.', null, -17.3860, -66.1410, 22),
  (30, 1, 'community', 'active', 'Sultán', 'Perro de barrio, de pelo corto y claro. Siempre lo ves en la plaza.', null, -17.3940, -66.1580, 28)
) as v (n, author, kind, status, name, descr, q, lat, lon, days);

update public.reports set closed_at = seen_at + interval '2 days' where status <> 'active';

alter table public.reports enable trigger reports_before_write;

-- El 18 queda oculto por moderación (hidden_at, no status).
update public.reports set hidden_at = now() - interval '6 days' where id = 'c1a41a00-0000-4000-8000-000000000018';

insert into public.report_attributes (report_id, size, sex, colors, has_collar, breed_guess)
select ('c1a41a00-0000-4000-8000-' || lpad(v.n::text, 12, '0'))::uuid, v.size::public.dog_size,
  v.sex::public.dog_sex, v.colors::public.dog_color[], v.collar, v.breed
from (values
  (1, 'medium', 'male', '{brown,white}', true, 'mestizo'),
  (2, 'small', 'female', '{black}', true, null),
  (3, 'medium', 'female', '{tan}', false, 'mestiza'),
  (4, 'large', 'male', '{black,tan}', true, 'pastor mestizo'),
  (5, 'small', 'female', '{cream,white}', false, 'faldero'),
  (6, 'medium', 'male', '{brindle}', true, null),
  (7, 'medium', 'male', '{brown}', false, null),
  (8, 'medium', 'female', '{black}', true, null),
  (9, 'large', 'male', '{tan,white}', false, 'mestizo'),
  (10, 'small', 'female', '{white}', true, 'faldero'),
  (11, 'medium', 'male', '{brown}', true, null),
  (12, 'medium', 'unknown', '{tan}', false, null),
  (13, 'small', 'female', '{black}', false, null),
  (14, 'small', 'unknown', '{cream}', false, null),
  (15, 'large', 'male', '{gray}', null, null),
  (16, 'medium', 'unknown', '{black,tan,white}', null, null),
  (17, 'medium', 'male', '{reddish}', true, null),
  (18, 'medium', 'unknown', '{brown}', null, null),
  (19, 'medium', 'male', '{tan}', false, null),
  (20, 'small', 'female', '{gray}', true, null),
  (21, 'medium', 'male', '{black,white}', false, null),
  (22, 'small', 'female', '{tan}', false, null),
  (23, 'medium', 'female', '{brindle}', false, null),
  (24, 'medium', 'male', '{white,brown}', false, null),
  (25, 'small', 'female', '{cream}', true, null),
  (26, 'small', 'unknown', '{black}', false, null),
  (27, 'large', 'male', '{reddish}', false, 'mestizo'),
  (28, 'medium', 'female', '{black}', false, null),
  (29, 'medium', 'male', '{brown,white}', false, null),
  (30, 'medium', 'male', '{cream,tan}', false, null)
) as v (n, size, sex, colors, collar, breed);

-- Coincidencias: Luna (2) con el avistamiento 11, Toby (1) con el refugio 24 (ya confirmado).
insert into public.matches (lost_report_id, other_report_id, score, status, decided_by, decided_at) values
  ('c1a41a00-0000-4000-8000-000000000002', 'c1a41a00-0000-4000-8000-000000000011', 0.71, 'suggested', null, null),
  ('c1a41a00-0000-4000-8000-000000000001', 'c1a41a00-0000-4000-8000-000000000024', 0.88, 'confirmed',
    'a0000000-0000-4000-8000-000000000001', now() - interval '1 day');

-- Solicitudes de contacto sobre avisos ajenos.
insert into public.contact_requests (report_id, requester_id, message, answer, status, decided_at) values
  ('c1a41a00-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000005',
    'Hola, creo haber visto a Toby cerca de mi casa esta mañana.', 'Tiene una mancha oscura en la oreja izquierda.', 'pending', null),
  ('c1a41a00-0000-4000-8000-000000000023', 'a0000000-0000-4000-8000-000000000003',
    'Hola, creo que es la perrita de mi vecina. ¿Podemos hablar?', 'Una franja oscura en el lomo.', 'accepted', now() - interval '1 day');
