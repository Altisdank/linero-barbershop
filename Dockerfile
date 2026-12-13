# Linero Barbershop: hemsida med bokning. Inga paket att installera, bara Node.
# Inte provbyggd än (ingen Docker-tjänst fanns där den skrevs).
FROM node:22-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data TRUST_PROXY=1
EXPOSE 8080
CMD ["node", "server.js"]
