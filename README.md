# Comida en familia

Planning semanal de la comida, 69 recetas, lista de la compra con productos de Mercadona y despensa, compartido
entre los móviles de casa. Es una PWA: se instala como una app y funciona sin conexión.

- **Semana**: quién come en casa cada día, qué se cocina y qué falta. Avisa si hay carne y come alguien que no la come.
- **Recetas**: 43 rápidas y 26 con más tiempo; 47 no llevan carne y las demás tienen versión sin carne. Todo se puede editar.
- **Compra**: envases enteros y precio aproximado. Lo que marcas como comprado pasa a la despensa.
- **Despensa**: ingredientes, raciones preparadas en el congelador y qué puedes cocinar con lo que hay.

## Publicarla en Cloudflare Pages

No hay servidor que mantener: la web, tres pequeñas funciones y la base de datos van en el mismo proyecto de Pages
y caben de sobra en el plan gratuito.

1. **Crea la base de datos.** En el panel de Cloudflare, *Storage & Databases → D1 SQL database → Create Database*, con el
   nombre `comida-familia`.
2. **Conecta el repositorio.** *Workers & Pages → Create application*. Abajo del todo, pulsa el enlace de Pages
   (*Get started* o *Continue to Pages*), luego *Import an existing Git repository*, y elige este repositorio. No uses la
   opción principal, que crea un Worker: esta app necesita Pages.
   - Build command: `npm run build`
   - Build output directory: `dist`
3. **Enlaza la base de datos.** En el proyecto, *Settings → Bindings → Add → D1 database bindings*:
   - Variable name: `DB` (tal cual, en mayúsculas)
   - Database: `comida-familia`
4. **Vuelve a desplegar** (*Deployments → Retry deployment*) para que coja la base de datos. Las tablas se crean solas.
5. **Abre la web y pulsa «Crear nuestra familia» enseguida.** Solo admite una familia: la primera que se cree.

Arrastrar la carpeta `dist` al panel no sirve, porque deja fuera las funciones. Si no quieres usar Git:
`npm run build && npx wrangler pages deploy dist`.

### Comprueba el catálogo

En *Ajustes* pon tu código postal y pulsa **Actualizar catálogo**. Si dice que no puede leer Mercadona, es que su web
rechaza las peticiones que vienen de Cloudflare. La app sigue funcionando con la copia de precios que lleva dentro
(`public/catalog.json`), que puedes renovar desde tu ordenador cuando quieras:

```bash
npm run catalogo -- 28001
```

Pon tu código postal y sube el cambio al repositorio.

## Cosas que conviene saber

- **El código familiar es la llave**: quien lo tenga ve y cambia todo. Está en *Ajustes*; guárdalo.
- **Si lo pierdes**, en la consola de D1 ejecuta `DELETE FROM family;` y vuelve a crear la familia. Los datos se conservan.
- **Copia de seguridad**: *Ajustes → Descargar copia*.
- **La API de Mercadona no es oficial** y puede cambiar sin aviso. Todo lo que depende de su formato está en
  `src/lib/mercadona.ts` y `scripts/snapshot-catalog.mjs`. Los precios son orientativos.
- La dieta de cada plato se calcula a partir de sus ingredientes. Para alergias, mira siempre la etiqueta.

## Desarrollo

```bash
npm install
npm run preview   # compila y abre la app con funciones y base de datos locales en http://localhost:8788
npm test
npm run typecheck
```

- `src/data/`: ingredientes y recetas.
- `src/lib/`: reglas (compra, existencias, dieta, sincronización), sin interfaz.
- `src/screens/`: pantallas.
- `functions/api/`: familia, sincronización y proxy de Mercadona.
