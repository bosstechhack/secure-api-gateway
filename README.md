<div align="center">

# 🛡️ Secure API Gateway

### Secure, Scalable & Dockerized API Gateway for Modern Backend Systems

<p>

![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-Backend-000000?style=for-the-badge&logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-Cache-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-Authentication-orange?style=for-the-badge)

</p>

**A production-inspired API Gateway that centralizes authentication, authorization, request routing, response caching, and security for backend services using Node.js, Express.js, PostgreSQL, Redis, and Docker.**

</div>

---

# 📖 Overview

Modern backend applications often consist of multiple independent services. Exposing each service directly to clients introduces challenges such as duplicated authentication logic, inconsistent security policies, increased network complexity, and limited scalability.

This project implements a **production-inspired API Gateway** that acts as the single entry point for backend services. The gateway authenticates incoming requests using JWT, enforces Role-Based Access Control (RBAC), applies rate limiting, serves cached responses through Redis, logs request metadata, and securely routes requests to downstream services using a reverse proxy.

Built with a modular architecture, the project demonstrates backend engineering concepts commonly used in modern distributed systems while remaining easy to extend with additional services and middleware.


# 🎯 Why an API Gateway?

Without an API Gateway, every client communicates directly with individual backend services.

This leads to:

- Duplicate authentication logic across services
- Multiple public endpoints
- Inconsistent security policies
- Difficult request monitoring
- Increased client complexity

By introducing an API Gateway, these concerns are centralized into a single layer responsible for:

- JWT Authentication
- Role-Based Authorization (RBAC)
- Rate Limiting
- Reverse Proxy
- Response Caching
- Centralized Logging
- Request Routing

This architecture improves maintainability, scalability, and security while keeping backend services focused on business logic.
# 🏗️ System Architecture

The following diagram presents the high-level architecture of the API Gateway and illustrates how client requests are authenticated, authorized, cached, and routed to downstream services.

```mermaid
flowchart TD

A[Client Request]
B[API Gateway]
C[JWT Authentication]
D[RBAC Authorization]
E[Rate Limiting]
F{Redis Cache}
G[Cached Response]
H[Reverse Proxy]
I[User Service]
J[(PostgreSQL)]
K[Generate Response]
L[Update Cache]
M[Return Response]

A --> B

B --> C

C -- Invalid --> X[401 Unauthorized]
C -- Valid --> D

D -- Denied --> Y[403 Forbidden]
D -- Allowed --> E

E -- Block --> Z[429 Too Many Requests]
E -- Pass --> F

F -- Hit --> G
F -- Miss --> H

H --> I
I --> J
J --> K
K --> L
L --> M
```

# ✨ Core Capabilities

The API Gateway is designed around four key engineering principles: **Security**, **Performance**, **Infrastructure**, and **Scalability**.

---

## 🔐 Security

- **JWT Authentication** for stateless user authentication.
- **Refresh Token Rotation** using Redis for secure session management.
- **Role-Based Access Control (RBAC)** to restrict access based on user roles.
- **Helmet** middleware for secure HTTP headers.
- **CORS** configuration to control cross-origin requests.
- **Password Hashing** using bcrypt before database storage.
- **API Rate Limiting** to mitigate abuse and brute-force attacks.

---

## ⚡ Performance

- **Redis Response Caching** reduces repeated database queries for frequently accessed GET endpoints.
- **Reverse Proxy** forwards requests efficiently to downstream services.
- **Connection Pooling** for PostgreSQL improves database performance.
- **Optimized Middleware Pipeline** minimizes request-processing overhead.

---

## 🏗 Infrastructure

- **Dockerized Deployment** for consistent environments across development and production.
- **Docker Compose** orchestrates the API Gateway, User Service, PostgreSQL, and Redis.
- **Modular Project Structure** separates controllers, services, repositories, middleware, and configuration.
- **Centralized Request Logging** captures request metadata for monitoring and debugging.

---

## 📈 Scalability

The modular architecture allows the API Gateway to support additional backend services with minimal configuration changes. As new services are introduced, the gateway continues to provide centralized authentication, authorization, request routing, response caching, and logging, enabling a clean separation between infrastructure concerns and business logic.

The API Gateway remains the single entry point while backend services evolve independently.

# 🛠 Technology Stack

| Category | Technologies |
|-----------|--------------|
| **Backend** | Node.js, Express.js |
| **Database** | PostgreSQL |
| **Caching** | Redis |
| **Authentication** | JWT, Refresh Tokens |
| **Authorization** | RBAC |
| **Containerization** | Docker, Docker Compose |
| **Reverse Proxy** | http-proxy-middleware |
| **Logging** | Morgan, Custom Logger |
| **Security** | Helmet, CORS, bcrypt |
| **Version Control** | Git, GitHub |


# 🧠 Engineering Decisions

The following design decisions were made while building the project.

| Decision | Reason |
|----------|--------|
| **API Gateway Pattern** | Centralizes authentication, routing, logging, and security. |
| **Redis for Response Caching** | Reduces response latency and minimizes repeated database queries. |
| **Redis for Refresh Tokens** | Enables fast token validation and easy token revocation. |
| **JWT Authentication** | Provides stateless authentication suitable for distributed systems. |
| **RBAC** | Restricts access based on user roles without duplicating authorization logic. |
| **Docker Compose** | Simplifies local deployment by orchestrating multiple services. |
| **PostgreSQL** | Reliable relational database for persistent user data. |
| **Modular Architecture** | Improves maintainability, readability, and scalability. |




# 📂 Repository Structure

```text
secure-api-gateway
│
├── Secure_Api_GateWays
│   │
│   ├── src
│   │   ├── config          # Environment & service configuration
│   │   ├── controllers     # Request handlers
│   │   ├── middlewares     # Authentication, RBAC, logging, rate limiting
│   │   ├── proxy           # Reverse proxy configuration
│   │   ├── repositories    # Database access layer
│   │   ├── routes          # API route definitions
│   │   ├── services        # Business logic
│   │   ├── utils           # Shared utilities
│   │   ├── validations     # Request validation
│   │   ├── app.js
│   │   └── server.js
│   │
│   ├── sql
│   │   └── schema.sql
│   │
│   ├── Dockerfile
│   └── package.json
│
├── User_Service
│   ├── routes
│   ├── Dockerfile
│   └── server.js
│
├── docker-compose.yml
├── README.md
└── .env.example
```

# 🔄 Request Lifecycle


| Step               | Description                                         |
| ------------------ | --------------------------------------------------- |
| **Authentication** | Validate JWT access token.                          |
| **Authorization**  | Verify user role using RBAC.                        |
| **Rate Limiting**  | Prevent request abuse before forwarding.            |
| **Redis Cache**    | Return cached GET responses when available.         |
| **Reverse Proxy**  | Forward cache misses to the User Service.           |
| **Database**       | Retrieve persistent data from PostgreSQL.           |
| **Cache Update**   | Store successful GET responses in Redis.            |
| **Response**       | Return the final response and log request metadata. |


# 🎯 Backend Concepts Demonstrated

- API Gateway Pattern
- Reverse Proxy
- JWT Authentication
- Refresh Token Rotation
- Role-Based Access Control (RBAC)
- Redis Response Caching
- Rate Limiting
- Dockerized Multi-Service Deployment
- PostgreSQL Integration
- Modular Backend Architecture

# 🚀 Quick Start

```bash
git clone https://github.com/bosstechhack/secure-api-gateway.git

cd secure-api-gateway

cp .env.example .env   # then fill in the values (see comments inside)

docker compose up --build
```

API Gateway

```
http://localhost:5000
```

To check everything works: `scripts/smoke-test.sh`. To put it on a server with HTTPS, see [docs/DEPLOY.md](docs/DEPLOY.md).

# 🗺️ Future Enhancements

The following enhancements are planned to further improve the project:

- API Documentation using Swagger / OpenAPI
- CI/CD Pipeline with GitHub Actions
- Monitoring & Metrics using Prometheus and Grafana
- Gateway-level Load Balancing for Multiple Service Instances
- Support for Additional Backend Services
- Kubernetes Deployment

- # 👨‍💻 Author

**Ashish Ranjan**

B.Tech Computer Science & Engineering

IIIT Kottayam

- GitHub: https://github.com/bosstechhack
- LinkedIn: https://www.linkedin.com/in/ashish-ranjan-5556922a1

---

⭐ If you found this project useful, consider giving it a star.

```
