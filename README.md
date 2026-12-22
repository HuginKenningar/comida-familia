# Comida en familia

Planning semanal de la comida, 69 recetas, lista de la compra con productos de Mercadona y despensa, compartido
entre los móviles de casa. Es una PWA: se instala como una app y funciona sin conexión.

- **Semana**: quién come en casa cada día, qué se cocina y qué falta. Avisa si hay carne y come alguien que no la come.
- **Recetas**: 43 rápidas y 26 con más tiempo; 47 no llevan carne y las demás tienen versión sin carne. Todo se puede editar.
- **Compra**: envases enteros y precio aproximado. Lo que marcas como comprado pasa a la despensa.
- **Despensa**: ingredientes, raciones preparadas en el congelador y qué puedes cocinar con lo que hay.

## Publicarla en Cloudflare

No hay servidor que mantener: las pantallas, una API pequeña y la base de datos van en un solo Worker de Cloudflare y
caben de sobra en el plan gratuito.

1. En el panel de Cloudflare, *Workers & Pages → Create application*, conecta GitHub y elige este repositorio.
2. Deja el nombre `comida-familia` y estos comandos:
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
3. Pulsa desplegar. La base de datos `comida-familia` se crea y se enlaza sola, y las tablas también.
4. Abre la dirección `.workers.dev` y pulsa **Crear nuestra familia** enseguida. Solo admite una: la primera que se cree.

A partir de ahí, cada cambio que subas a `main` se publica solo.

**Si el despliegue falla por permisos de D1**, enlaza la base de datos por su identificador: créala en *Storage &
Databases → D1 SQL database* con el nombre `comida-familia`, copia su *Database ID* y añádelo en `wrangler.jsonc`, dentro
de `d1_databases`: `"database_id": "…"`. No es una contraseña, puede estar en el repositorio.

### Comprueba el catálogo

En *Ajustes* pon tu código postal y pulsa **Actualizar catálogo**. Si dice que no puede leer Mercadona, es que su web
rechaza las peticiones que vienen de Cloudflare. La app sigue funcionando con la copia de precios que lleva dentro
(`public/catalog.json`), que puedes renovar desde tu ordenador cuando quieras:

```bash
npm run catalogo -- 28001
```

Pon tu código postal y sube el cambio al repositorio.

## Cosas que conviene saber

- **El código familiar es la llave**: quien lo tenga ve y cambia todo. Está en *Ajustes*; guárdalo. Si se filtra o perdéis un
  móvil, *Ajustes → Cambiar el código*: el anterior deja de valer y los datos se conservan.
- **Si lo pierdes**, en la consola de D1 ejecuta `DELETE FROM family;` y vuelve a crear la familia. Los datos se conservan.
- **Nadie puede hacerte pagar** en el plan gratuito de Cloudflare: si se gastan las 100.000 peticiones del día, rechaza las
  siguientes hasta las 00:00 UTC. La app sigue funcionando en cada móvil y envía los cambios después. Comprueba en
  *Billing → Subscriptions* que no aparece «Workers Paid».
- **Copia de seguridad**: *Ajustes → Descargar copia*.
- **La API de Mercadona no es oficial** y puede cambiar sin aviso. Todo lo que depende de su formato está en
  `src/lib/mercadona.ts` y `scripts/snapshot-catalog.mjs`. Los precios son orientativos.
- La dieta de cada plato se calcula a partir de sus ingredientes. Para alergias, mira siempre la etiqueta.

## Desarrollo

```bash
npm install
npm run preview   # compila y abre la app con API y base de datos locales en http://localhost:8788
npm test
npm run typecheck
```

- `src/data/`: ingredientes y recetas.
- `src/lib/`: reglas (compra, existencias, dieta, sincronización), sin interfaz.
- `src/screens/`: pantallas.
- `functions/api/`: familia, sincronización y proxy de Mercadona.
