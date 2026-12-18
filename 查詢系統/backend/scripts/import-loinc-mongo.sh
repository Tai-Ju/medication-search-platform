#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
DATA_DIR="${1:-$ROOT_DIR/../LOINC_db}"
MONGO_URI="${MONGO_URI:-mongodb://${MONGO_USER}:${MONGO_PASS}@${MONGO_HOST:-REMOTE_SERVER_IP}:${MONGO_PORT:-2700}/?authSource=admin&directConnection=true}"
SEARCH_SYSTEM_DB_NAME="${SEARCH_SYSTEM_DB_NAME:-search_system_db}"

if ! command -v mongoimport >/dev/null 2>&1; then
  echo "mongoimport not found. Please install MongoDB Database Tools first."
  exit 1
fi

echo "Importing LOINC data into database: ${SEARCH_SYSTEM_DB_NAME}"

mongoimport --uri "$MONGO_URI" --db "$SEARCH_SYSTEM_DB_NAME" --collection Loinc_DB.loinc_terms --type csv --headerline --drop "$DATA_DIR/search_system_db.loinc_terms.csv"
mongoimport --uri "$MONGO_URI" --db "$SEARCH_SYSTEM_DB_NAME" --collection Loinc_DB.loinc_tree_nodes --type csv --headerline --drop "$DATA_DIR/search_system_db.loinc_tree_nodes.csv"
mongoimport --uri "$MONGO_URI" --db "$SEARCH_SYSTEM_DB_NAME" --collection Loinc_DB.loinc_term_paths --type csv --headerline --drop "$DATA_DIR/search_system_db.loinc_term_paths.csv"

if [ -f "$DATA_DIR/search_system_db.loinc_tree_map.csv" ]; then
  mongoimport --uri "$MONGO_URI" --db "$SEARCH_SYSTEM_DB_NAME" --collection Loinc_DB.loinc_tree_map --type csv --headerline --drop "$DATA_DIR/search_system_db.loinc_tree_map.csv"
fi

if [ -f "$DATA_DIR/search_system_db.loinc_parts.csv" ]; then
  mongoimport --uri "$MONGO_URI" --db "$SEARCH_SYSTEM_DB_NAME" --collection Loinc_DB.loinc_parts --type csv --headerline --drop "$DATA_DIR/search_system_db.loinc_parts.csv"
fi

echo "LOINC CSV import completed into ${SEARCH_SYSTEM_DB_NAME}."
