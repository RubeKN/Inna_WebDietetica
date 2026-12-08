## Qué cambia

<!-- En una o dos líneas: qué y por qué. -->

## Qué tiendas toca

- [ ] Todas (código compartido)
- [ ] Solo: <!-- oui / vital / raices -->

## Cómo lo probé

- [ ] Las pruebas pasan (se ven en *Checks*)
- [ ] Lo miré en las tiendas que toca (`make vista MARCA=...` o en el servidor)
- [ ] Si toca la base de datos: hay migración en `backend/migrations/` y hice `make backup` antes de actualizar

## Después de mergear a `prod`

En el servidor, en la carpeta de cada tienda: `make update`
