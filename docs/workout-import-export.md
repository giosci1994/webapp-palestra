# Workout import and CSV export

The API can import workouts recorded elsewhere and export training data as CSV. All routes require the authenticated user; imported workouts always belong to that user, never to an id supplied in the request body.

## Import workouts

`POST /api/v1/sessioni/importa` accepts a JSON body with a `sedute` array of 1–25 workouts. Each workout has:

- `chiave`: a client-chosen string returned with its result, so the client can match successes and failures;
- `titolo`, `dataInizio`, `durataMinuti`, `noteFinali` and `serie`;
- 1–300 sets in `serie`. Weights are kilograms and distances are kilometres; the client performs any unit conversion.

Each set contains `esercizioId`, `serieNumero`, `tipo` (`LAVORO`, `RISCALDAMENTO`, `DROP` or `CEDIMENTO`), `pesoEffettivo`, `repEffettive`, and optional `rpe`, `distanzaKm`, `durataMinuti`, `noteSerie` and `gruppo`. An exercise id must already exist: import never creates exercises. `gruppo` is a positive integer or null.

The app reads the CSV files of Strong, Hevy and FitNotes on the phone and sends only the chosen workouts. What it does not keep: RPE is stored as a whole number from 1 to 10 (Hevy's 8.5 becomes 9), Strong's `Rest Timer` and `Note` rows are skipped, and a duration in seconds that is not a whole minute goes into the set's notes as `mm:ss`.

Start instants include a time zone. They may be older than two years, but must not be before 1970 or in the future (apart from the same five-minute clock tolerance as `/sessioni/passata`). A null `durataMinuti` produces a closed workout whose end equals its start. Imported workouts have no plan id; their title is stored on the session.

Each workout is saved in its own transaction, including its sets and personal-record updates. A bad workout therefore leaves no partial data and does not stop the others. The HTTP response is 200 with `dati.risultati`; every entry contains `chiave` and either `{ importata: true, id }` or `{ importata: false, errore }`, with a translated error.

`GET /api/v1/sessioni/inizi` returns every workout start of the authenticated user as ISO UTC strings. A client can compare these instants before importing, without sending the source file.

## CSV downloads

`GET /api/v1/utenti/esportazione.csv?tipo=allenamenti` downloads one row per set. Workouts are ordered by start instant and sets by registration order. A workout without sets still has a row, with empty set columns. Its title falls back to the plan title when the session has no title. The columns are:

```text
workout_start,workout_end,workout_title,exercise_name,exercise_name_it,set_number,set_type,completed,weight,weight_unit,reps,rpe,distance_km,duration_minutes,set_notes,workout_notes,superset_group,duration_seconds,per_side
```

`duration_seconds` is the time held by a timed set (a plank) and is empty for sets by reps; `duration_minutes` stays for cardio. `per_side` is `true` when the reps of the set were counted for each side (the volume counts them twice) and `false` otherwise.

`GET /api/v1/utenti/esportazione.csv?tipo=misurazioni` downloads body measurements, with English snake_case headers and units in names such as `weight_kg`, `body_fat_pct`, `waist_cm` and `left_arm_cm`. Internal ids are omitted.

Both downloads contain only the authenticated user's data. They use UTF-8 with a byte-order mark, CRLF rows and RFC 4180 quoting. Dates are ISO UTC, weights are always kilograms and decimal numbers use a dot. Text beginning with `=`, `+`, `-`, `@`, tab or carriage return is prefixed with an apostrophe to prevent spreadsheet formulas; actual numbers, including negative assisted weights, remain numeric. A missing or unknown `tipo` returns 400.
