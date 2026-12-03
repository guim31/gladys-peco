# PECO Outage Counter

El número de clientes de PECO sin luz en Gladys, por condado y para toda la
zona atendida (sureste de Pensilvania), desde el mapa público de cortes de
PECO: clientes sin luz, clientes atendidos, proporción, cortes en curso y la
alerta que PECO muestra en su mapa durante una tormenta.

Desarrollada sin cuenta de PECO, ya que el mapa es público: sus comentarios son bienvenidos.
Sin relación con PECO ni Exelon.

## Lo que obtiene

- Un dispositivo **Cortes de PECO (todos los condados)**: clientes sin luz,
  clientes atendidos, proporción de clientes sin luz, cortes en curso, y si
  hay una alerta en el mapa de cortes, con su título.
- Un dispositivo por **condado** seguido (Bucks, Chester, Delaware,
  Montgomery, Philadelphia, York): las mismas cuatro cifras.
- Dos disparadores de escena: clientes sin luz por encima de un umbral (en un
  condado o para todo PECO) y una nueva alerta en el mapa.
- Un widget del panel y un botón para probar el mapa.

## Requisitos

- Gladys Assistant 5.3.0 o posterior.
- Acceso a Internet desde Gladys hacia `kubra.io`, el alojamiento del mapa de
  cortes de PECO.
- Sin cuenta ni clave.

## Instalación

En Gladys, abra **Integraciones → Instalar desde GitHub** e introduzca
`https://github.com/guim31/gladys-peco`.

## Configuración

- **Condados a seguir**: un dispositivo por condado. Déjelo vacío para tener
  solo el dispositivo de todo PECO.
- **Intervalo de actualización (minutos)**: 15 por defecto, 5 como mínimo. El
  propio mapa se actualiza cada 15 minutos aproximadamente.
- **Umbral de corte (clientes sin luz)**: para el disparador de abajo. Vacío:
  desactivado.
- **Idioma de los nombres**: el idioma de los nombres de dispositivos y
  funciones (fijados al añadirlos) y de los mensajes. Francés por defecto.

Abra luego la pestaña **Descubrimiento** y añada los dispositivos que desee.

## Dispositivos

### Cortes de PECO (todos los condados)

- **Clientes sin luz**: clientes sin electricidad en este momento.
- **Clientes atendidos**: clientes de PECO.
- **Proporción de clientes sin luz**: en %, dos decimales, calculada a partir
  de las dos cifras (el propio mapa solo indica «menos del 5 %»).
- **Cortes en curso**: el número de incidencias.
- **Alerta en el mapa de cortes**: 1 cuando PECO muestra una alerta
  (tormenta, evento mayor), si no 0.
- **Aviso del mapa de cortes**: su título, o «Ninguna alerta en el mapa».

### Condado

Las mismas cuatro cifras para un condado.

## Escenas

### Clientes de PECO sin luz por encima del umbral

Se activa cuando los clientes sin luz de un condado, o de todo PECO, superan
el umbral de la configuración. Se vigilan todos los condados, incluso sin su
dispositivo. Una vez por cruce, y de nuevo solo después de bajar al 80 % del
umbral. El campo **Zonas** lo limita a algunos condados o a todo PECO.
Variables: código de la zona (`BUCKS`… o `TOTAL`), nombre de la zona,
clientes sin luz, clientes atendidos, proporción, cortes, umbral.

### Alerta en el mapa de cortes de PECO

Se activa cuando PECO publica una alerta en su mapa de cortes o cambia su
texto. Variables: título y texto (500 caracteres como máximo), para una
notificación.

## Panel

### Widget Cortes de PECO

Clientes sin luz, proporción y cortes de todo PECO, la alerta del mapa, una
curva de 24 h de los clientes sin luz (una vez añadido el dispositivo «todos
los condados») y una fila por condado: sin luz / atendidos y la proporción.
La alerta, la curva y los condados se pueden ocultar por separado.

## Acciones

**Probar el mapa de cortes de PECO** lee el mapa ahora y muestra las cifras
de todo PECO, en verde; un error en rojo si el mapa no se puede leer.

## Datos y límites

- Las cifras son las del mapa público de cortes de PECO, alojado por Kubra.
  Son estimaciones de PECO, con unos minutos de retraso respecto al terreno.
- La integración lee el mapa al intervalo elegido, solo si hay un dispositivo
  añadido, un umbral o el widget visible. Una lectura son dos o tres
  peticiones pequeñas; el informe no se vuelve a descargar mientras el mapa
  no cambie.
- Las cifras de más de 3 horas no se publican: el estado de conexión lo
  indica.
- No se puede comprobar su propio contador: haría falta su cuenta de PECO.
- Las demás compañías de Exelon (ComEd, BGE, Pepco, Delmarva, Atlantic City
  Electric) aún no están disponibles.

## Solución de problemas

- **El estado indica que el mapa no se puede leer**: Kubra o su acceso a
  Internet está caído; la integración lo vuelve a intentar en el siguiente
  intervalo. El botón **Probar** muestra el error.
- **Un condado no tiene valor**: el mapa no lo nombró en su último informe.
- **El widget no tiene curva**: añada el dispositivo «todos los condados».
- Registros: `LOG_LEVEL=debug` muestra cada lectura.

## Créditos

Los identificadores del mapa provienen de la biblioteca Python `peco` de
IceBotYT (MIT), usada por la integración PECO de Home Assistant (Apache 2.0).
El nombre y el logotipo de PECO pertenecen a PECO, una empresa de Exelon.
