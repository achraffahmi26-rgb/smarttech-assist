# Sauvegarde de la base de données

Script : `scripts/backup-db.sh` (à la racine du repo).

```bash
# SQLite (dev) — DATABASE_URL lu depuis l'environnement ou backend/.env
scripts/backup-db.sh                 # -> ./backups/smarttech-YYYYMMDD-HHMMSS.db
scripts/backup-db.sh /mnt/backups    # dossier de sortie explicite
BACKUP_DIR=/mnt/backups scripts/backup-db.sh

# MySQL (prod)
DATABASE_URL="mysql://user:pass@host:3306/smarttech" scripts/backup-db.sh
# -> ./backups/smarttech-YYYYMMDD-HHMMSS.sql (mysqldump --single-transaction)
```

- SQLite : chemins `file:` résolus comme Prisma (relatifs à
  `backend/prisma/`). Si `sqlite3` est installé, `.backup` produit une copie
  cohérente même API en marche ; sinon copie de fichier simple (arrêter
  l'API ou accepter un risque d'incohérence si des écritures sont en cours).
- MySQL : requiert `mysqldump`. Le mot de passe passe par `MYSQL_PWD`,
  jamais en argument de commande ni affiché.
- Les sauvegardes contiennent des données personnelles (e-mails, tickets) :
  les stocker hors du repo, accès restreint, chiffrées si possible.
  `backups/` ne doit jamais être commité.

## Restauration

```bash
# SQLite : arrêter l'API, remplacer le fichier, redémarrer
cp backups/smarttech-YYYYMMDD-HHMMSS.db backend/prisma/dev.db

# MySQL
mysql -h host -u user -p smarttech < backups/smarttech-YYYYMMDD-HHMMSS.sql
```

Après restauration, vérifier `GET /api/health` et une connexion.

## Planification (exemple cron, tous les jours à 03:00)

```cron
0 3 * * * cd /path/to/smarttech-assist && scripts/backup-db.sh >> backups/backup.log 2>&1
```

Penser à une rotation (ex. garder 14 jours) et à tester une restauration :
une sauvegarde jamais restaurée n'est pas une sauvegarde vérifiée.
