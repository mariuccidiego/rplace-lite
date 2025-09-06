FROM node:18-alpine

WORKDIR /app

# Install deps first (better layer caching)
COPY package*.json ./
RUN npm install

# Copy the rest
COPY . .

EXPOSE 4000

# Default: production start. In docker-compose we’ll override to use nodemon during dev.
CMD ["npm", "start"]