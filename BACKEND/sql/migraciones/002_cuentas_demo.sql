-- =====================================================================
-- Cuidarte+ v2.0 · Migración 002: cuentas de demostración con contraseñas que cumplen la política
-- (12+ caracteres, mayúscula, minúscula, número y símbolo). Solo se guardan los hashes bcrypt.
-- Las contraseñas de estas cuentas ficticias se documentan en el README.
-- =====================================================================
UPDATE usuarios SET contrasena = '$2b$10$WJEgm0oYWmOe1xNpJRgkMuBhNoBQ/7KCG8wWb2l8gS0/Mz59jd2Du' WHERE nombre_usuario = 'admin';
UPDATE usuarios SET contrasena = '$2b$10$cTf7TQt7Ex7pb75eQ3F1LOjVSU2jBC8atzqibRJRUCIf9Yirw9aZy' WHERE nombre_usuario = 'medico';
UPDATE usuarios SET contrasena = '$2b$10$9BPywoAhAohk.v/9S3Frl./1CSc0jrjviT6p3zJIkDVQblcN5LU1S' WHERE nombre_usuario = 'paciente';
