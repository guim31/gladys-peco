# PECO Outage Counter

Le nombre de clients PECO privés de courant dans Gladys, par comté et pour
toute la zone desservie (sud-est de la Pennsylvanie), d'après la carte
publique des pannes de PECO : clients coupés, clients desservis, part coupée,
pannes en cours et l'alerte que PECO affiche sur sa carte pendant une tempête.

Développée sans compte PECO, la carte étant publique : les retours sont les bienvenus.
Sans lien avec PECO ni Exelon.

## Ce que vous obtenez

- Un appareil **Pannes PECO (tous les comtés)** : clients privés de courant,
  clients desservis, part des clients coupés, pannes en cours, et la présence
  d'une alerte sur la carte des pannes, avec son titre.
- Un appareil par **comté** suivi (Bucks, Chester, Delaware, Montgomery,
  Philadelphia, York) : les quatre mêmes chiffres.
- Deux déclencheurs de scène : clients coupés au-dessus d'un seuil (dans un
  comté ou pour tout PECO), et nouvelle alerte sur la carte.
- Un widget de tableau de bord, et un bouton pour tester la carte.

## Prérequis

- Gladys Assistant 5.3.0 ou plus récent.
- Un accès à Internet de Gladys vers `kubra.io`, l'hébergeur de la carte des
  pannes de PECO.
- Ni compte, ni clé.

## Installation

Dans Gladys, ouvrez **Intégrations → Installer depuis GitHub** et saisissez
`https://github.com/guim31/gladys-peco`.

## Configuration

- **Comtés à suivre** : un appareil par comté. Laisser vide pour n'avoir que
  l'appareil de tout PECO.
- **Intervalle de rafraîchissement (minutes)** : 15 par défaut, 5 au minimum.
  La carte elle-même est mise à jour environ toutes les 15 minutes.
- **Seuil de panne (clients coupés)** : pour le déclencheur ci-dessous. Vide :
  désactivé.
- **Langue des noms** : la langue des noms d'appareils et de fonctionnalités
  (figés une fois l'appareil ajouté) et des messages. Français par défaut.

Ouvrez ensuite l'onglet **Découverte** et ajoutez les appareils voulus.

## Appareils

### Pannes PECO (tous les comtés)

- **Clients privés de courant** : clients sans courant en ce moment.
- **Clients desservis** : clients de PECO.
- **Part des clients coupés** : en %, deux décimales, calculée à partir des
  deux nombres (la carte elle-même n'indique que « moins de 5 % »).
- **Pannes en cours** : le nombre d'incidents.
- **Alerte sur la carte des pannes** : 1 quand PECO affiche une alerte
  (tempête, événement majeur), sinon 0.
- **Alerte de la carte des pannes** : son titre, ou « Aucune alerte sur la
  carte ».

### Comté

Les quatre mêmes chiffres pour un comté.

## Scènes

### Clients PECO coupés au-dessus du seuil

Se déclenche quand les clients coupés d'un comté, ou de tout PECO, passent
au-dessus du seuil de la configuration. Tous les comtés sont surveillés, même
sans leur appareil. Une fois par passage, puis de nouveau seulement après une
redescente à 80 % du seuil. Le champ **Zones** le limite à certains comtés ou
à tout PECO. Variables : code de la zone (`BUCKS`… ou `TOTAL`), nom de la
zone, clients coupés, clients desservis, part coupée, pannes, seuil.

### Alerte sur la carte des pannes PECO

Se déclenche quand PECO publie une alerte sur sa carte des pannes, ou en
change le texte. Variables : titre et texte (500 caractères au plus), pour
une notification.

## Tableau de bord

### Widget Pannes PECO

Clients coupés, part coupée et pannes de tout PECO, l'alerte de la carte, une
courbe des clients coupés sur 24 h (une fois l'appareil « tous les comtés »
ajouté) et une ligne par comté : clients coupés / desservis et la part.
L'alerte, la courbe et les comtés se masquent chacun par un réglage.

## Actions

**Tester la carte des pannes PECO** lit la carte tout de suite et affiche les
chiffres de tout PECO, en vert ; une erreur en rouge si la carte est
illisible.

## Données et limites

- Les chiffres sont ceux de la carte publique des pannes de PECO, hébergée par
  Kubra. Ce sont des estimations de PECO, en retard de quelques minutes sur le
  terrain.
- L'intégration lit la carte à l'intervalle choisi, seulement si un appareil
  est ajouté, si le seuil est rempli ou si le widget est affiché. Une lecture,
  c'est deux ou trois petites requêtes ; le rapport n'est pas retéléchargé tant
  que la carte n'a pas changé.
- Des chiffres de plus de 3 heures ne sont pas publiés : le statut de
  connexion le signale.
- Votre propre compteur ne peut pas être vérifié : il faudrait votre compte
  PECO.
- Les autres compagnies d'Exelon (ComEd, BGE, Pepco, Delmarva, Atlantic City
  Electric) ne sont pas encore prises en charge.

## Dépannage

- **Le statut indique que la carte est illisible** : Kubra ou votre accès à
  Internet est en panne ; l'intégration réessaie à l'intervalle suivant. Le
  bouton **Tester** affiche l'erreur.
- **Un comté n'a pas de valeur** : la carte ne l'a pas cité dans son dernier
  rapport.
- **Le widget n'a pas de courbe** : ajoutez l'appareil « tous les comtés ».
- Journaux : `LOG_LEVEL=debug` montre chaque lecture.

## Crédits

Les identifiants de la carte viennent de la bibliothèque Python `peco` de
IceBotYT (MIT), utilisée par l'intégration PECO de Home Assistant (Apache
2.0). Le nom et le logo PECO appartiennent à PECO, une société d'Exelon.
