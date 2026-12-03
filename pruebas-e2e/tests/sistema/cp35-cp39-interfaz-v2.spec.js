// PRUEBAS DE SISTEMA EN LA INTERFAZ de las funcionalidades nuevas de la v2.0:
// CP-35 (búsqueda de pacientes, RF-2.2), CP-36 (exámenes desde la ficha del paciente, NFR-USAB-4),
// CP-37 (carga múltiple y formatos en la interfaz, RF-4.3), CP-38 (control de acceso por rol en la
// interfaz) y CP-39 (cierre de sesión con revocación del token, RF-1.2).
const { test, expect } = require("@playwright/test");
const { nuevaApi, token, auth, crearExamen, iniciarSesionComo, PDF, TIPO } = require("../apoyo");

test.describe("CP-35 · Búsqueda de pacientes en la interfaz (RF-2.2)", () => {
  test("CP-35 UI-01 · Buscar por nombre muestra una lista de resultados y abre la ficha seleccionada", async ({ page }) => {
    await iniciarSesionComo(page, "medico");
    await page.getByRole("link", { name: "Ir a Pacientes" }).click();
    await page.getByTestId("input-buscar-paciente").fill("gonzález");
    await page.getByTestId("button-buscar-paciente").click();
    const resultados = page.getByTestId("resultados-busqueda");
    await expect(resultados.getByText("María González Rojas")).toBeVisible();
    await resultados.getByText("María González Rojas").click();
    await expect(page).toHaveURL(/\/pacientes\/2$/);
    await expect(page.getByRole("heading", { name: "María González Rojas" })).toBeVisible();
  });

  test("CP-35 UI-02 · Una búsqueda de 1 carácter muestra un mensaje de ayuda junto al campo (sin llamar a la API)", async ({ page }) => {
    await iniciarSesionComo(page, "medico");
    await page.goto("/pacientes");
    let llamadas = 0;
    page.on("request", (r) => r.url().includes("/pacientes/buscar") && llamadas++);
    await page.getByTestId("input-buscar-paciente").fill("a");
    await page.getByTestId("button-buscar-paciente").click();
    await expect(page.getByText(/Ingrese al menos 2 caracteres/)).toBeVisible();
    expect(llamadas).toBe(0);
  });

  test("CP-35 UI-03 · La ficha advierte cuando el RUT registrado tiene un dígito verificador inválido (dato histórico)", async ({ page }) => {
    await iniciarSesionComo(page, "medico");
    await page.goto("/pacientes/2"); // RUT semilla 16789456-K (el dígito correcto es 9)
    await expect(page.getByText(/no tiene un dígito verificador válido/)).toBeVisible();
  });
});

test.describe("CP-36 · Exámenes desde la ficha del paciente (NFR-USAB-4)", () => {
  test("CP-36 UI-01 · El formulario de examen dentro de la ficha no pide elegir paciente (queda fijado)", async ({ page }) => {
    await iniciarSesionComo(page, "medico");
    await page.goto("/pacientes/1");
    await page.getByRole("tab", { name: "Nuevo Examen" }).click();
    await expect(page.getByRole("combobox", { name: "Tipo de Examen" })).toBeVisible();
    await expect(page.getByLabel("Paciente", { exact: true })).toHaveCount(0);
  });

  test("CP-36 UI-02 · La ruta antigua /examenes redirige al médico a Pacientes y al paciente a Mis Resultados", async ({ page }) => {
    await iniciarSesionComo(page, "medico");
    await page.goto("/examenes");
    await expect(page).toHaveURL(/\/pacientes$/);
    await page.getByRole("button", { name: "Menú de usuario" }).click();
    await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
    await iniciarSesionComo(page, "paciente");
    await page.goto("/examenes");
    await expect(page).toHaveURL(/\/mis-resultados$/);
  });
});

test.describe("CP-37 · Carga de documentos en la interfaz (RF-4.3)", () => {
  test("CP-37 UI-01 · En el detalle del examen se suben varios archivos a la vez y se rechaza un ejecutable con un mensaje claro", async ({ page }) => {
    const api = await nuevaApi();
    const tMedico = await token(api, "medico");
    const examen = (await crearExamen(api, tMedico, 1, TIPO.hemograma, "Carga múltiple UI")).body;
    await iniciarSesionComo(page, "medico");
    await page.goto(`/pacientes/1/examenes/${examen.id}`);
    await page.getByRole("button", { name: "Subir Documentos" }).click();
    const subida = page.waitForResponse((r) => r.url().endsWith("/documentos") && r.request().method() === "POST");
    await page.getByTestId("input-documentos-detalle").setInputFiles([
      { name: "informe.pdf", mimeType: "application/pdf", buffer: PDF },
      { name: "placa.png", mimeType: "image/png", buffer: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]) },
      { name: "virus.exe", mimeType: "application/x-msdownload", buffer: Buffer.concat([Buffer.from("MZ"), Buffer.alloc(64, 7)]) },
    ]);
    // El ejecutable se descarta antes de enviarlo, con el motivo; los otros dos se suben en una sola petición
    await expect(page.getByText(/virus\.exe: formato no permitido/)).toBeVisible();
    const r = await subida;
    expect(r.status()).toBe(201);
    expect((await r.json()).documentos.map((d) => d.nombre_archivo)).toEqual(expect.arrayContaining(["informe.pdf", "placa.png"]));
    await expect(page.getByRole("button", { name: "informe.pdf", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "placa.png", exact: true })).toBeVisible();
  });
});

test.describe("CP-38 · Control de acceso por rol en la interfaz (RB-1)", () => {
  test("CP-38 UI-01 · El paciente no ve la sección Pacientes y, si escribe la URL, no accede a fichas", async ({ page }) => {
    await iniciarSesionComo(page, "paciente");
    await expect(page.getByRole("link", { name: "Ir a Pacientes" })).toHaveCount(0);
    await page.goto("/pacientes/2");
    await expect(page.getByRole("alert").getByText("No tiene acceso a esta sección.")).toBeVisible();
  });

  test("CP-38 UI-02 · En Mi Cuenta, la ficha clínica del paciente es de solo lectura", async ({ page }) => {
    await iniciarSesionComo(page, "paciente");
    await page.getByRole("button", { name: "Menú de usuario" }).click();
    await page.getByRole("menuitem", { name: /Editar cuenta|Mi cuenta|Editar/ }).first().click();
    await expect(page.getByText(/solo pueden ser modificados por su médico/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Actualizar Información del Paciente" })).toHaveCount(0);
  });
});

test("CP-39 UI-01 · Cerrar sesión en la interfaz revoca el token en el servidor (RF-1.2)", async ({ page }) => {
  await iniciarSesionComo(page, "medico");
  const tokenSesion = await page.evaluate(() => localStorage.getItem("token"));
  const api = await nuevaApi();
  expect((await api.get("/pacientes", { headers: auth(tokenSesion) })).status()).toBe(200);
  await page.getByRole("button", { name: "Menú de usuario" }).click();
  await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login/);
  expect((await api.get("/pacientes", { headers: auth(tokenSesion) })).status()).toBe(401);
  expect(await page.evaluate(() => localStorage.getItem("refresh_token"))).toBeNull();
});
