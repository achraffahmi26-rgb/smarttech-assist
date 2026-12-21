FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npx prisma generate --schema prisma/schema.prisma && npm run build
EXPOSE 4000
CMD ["sh", "-c", "npx prisma db push --schema prisma/schema.prisma && node dist/src/index.js"]
