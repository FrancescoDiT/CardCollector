# What the server needs beside the app: the migrations, the backup and the price files. compose.zimaos.yaml uses it, where there is no clone.
# GitHub builds it from the root of the repository: docker build -f ops/Dockerfile . Everybody can download it, so no secret goes in here.
FROM amacneil/dbmate:2.39.0 AS dbmate

FROM postgres:18.7
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates python3 && rm -rf /var/lib/apt/lists/*
COPY --from=dbmate /usr/local/bin/dbmate /usr/local/bin/dbmate
COPY ops/backup.sh ops/prices.py ops/roles.sql ops/setup.sh /ops/
COPY db/migrations /db/migrations
ENTRYPOINT []
CMD ["sh", "/ops/setup.sh"]
