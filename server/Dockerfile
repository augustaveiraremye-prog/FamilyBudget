
FROM node:22-alpine

WORKDIR /app

# Install production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy backend source
COPY . .

# Fly.io application port
EXPOSE 8080

# Start the backend
CMD ["npm", "start"]
