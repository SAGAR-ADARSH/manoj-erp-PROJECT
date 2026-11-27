FROM node:20-alpine

WORKDIR /app

# Prisma needs openssl on alpine
RUN apk add --no-cache openssl

COPY package*.json ./
RUN npm ci --omit=dev

COPY prisma ./prisma
RUN npx prisma generate

COPY src ./src

RUN mkdir -p uploads/submissions uploads/assignments uploads/notes

EXPOSE 5000
CMD ["node", "src/server.js"]
