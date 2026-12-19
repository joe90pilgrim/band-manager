# Rock Manager game: build the Vite app, then serve the static files with nginx on Cloud Run.
# The game imports the music system from code/src and copies the audio banks from code/bank at build time.

FROM node:22-alpine AS build
WORKDIR /app
COPY game/package.json game/package-lock.json game/
RUN cd game && npm ci
COPY code/src code/src
COPY code/bank code/bank
COPY game game
RUN cd game && npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/game/dist /usr/share/nginx/html
EXPOSE 8080
