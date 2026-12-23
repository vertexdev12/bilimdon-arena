FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/webapp/package.json apps/webapp/
RUN npm ci --workspaces --include-workspace-root
COPY . .
RUN npm run build -w @bilimdon/server

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/server/dist ./dist
COPY --from=build /app/apps/server/drizzle ./drizzle
COPY --from=build /app/apps/server/data ./data
EXPOSE 8080
# index.js ishga tushganda migratsiya va seed avtomatik bajariladi
CMD ["node", "dist/index.js"]
